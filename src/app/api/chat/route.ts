import { NextResponse } from "next/server";
import { requireMember } from "@/lib/auth";
import { rateLimit, clientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const CHAT_MESSAGE_MAX_LENGTH = 1000;
/** Turns the model sees, counting the message being sent. */
const CHAT_CONTEXT_MESSAGES = 12;
const DEMO_MESSAGES = 15;
const ALL_DEMO_MESSAGES = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The models to ask, in order. A reply is a line or two of small talk, so
 * Google's quickest model goes first. 3.6 Flash writes a bit better, but took
 * 10 to 35 seconds a message when this was measured in December 2026.
 */
const MODELS = [
  { model: "gemini-3.5-flash-lite", timeoutMs: 12_000 },
  { model: "gemini-3.6-flash", timeoutMs: 30_000 },
];

async function askGemini(apiKey: string, model: string, timeoutMs: number, body: string): Promise<string> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    // Key in a header, not the URL, so it never lands in proxy/access logs.
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`HTTP ${response.status} ${data.error?.message ?? ""}`.trim());
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error("empty answer");
  return text;
}

/**
 * The simulated seller's next message, or null if no model answered. `timing`
 * is a Server-Timing header, so a slow or failing model shows up in the
 * browser's network tab.
 */
async function sellerReply(apiKey: string, systemPrompt: string, conversation: Array<{ role: "user" | "seller"; text: string }>) {
  const body = JSON.stringify({
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents: conversation.map(({ role, text }) => ({ role: role === "user" ? "user" : "model", parts: [{ text }] })),
  });

  const tries: string[] = [];
  for (const { model, timeoutMs } of MODELS) {
    const started = Date.now();
    const note = (result: string) => tries.push(`${model};dur=${Date.now() - started};desc="${result}"`);
    try {
      const reply = await askGemini(apiKey, model, timeoutMs, body);
      note("ok");
      return { reply, timing: tries.join(", ") };
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      note(error instanceof Error && error.name === "TimeoutError" ? "timeout" : (/^HTTP \d+/.exec(message)?.[0] ?? "failed"));
      console.warn(`Practice chat: ${model} didn't answer: ${message}`);
    }
  }
  return { reply: null, timing: tries.join(", ") };
}

export async function GET(request: Request) {
  const member = await requireMember();
  if ("response" in member) return member.response;
  const { db } = member;

  const { searchParams } = new URL(request.url);
  const leadId = searchParams.get("leadId");

  if (!leadId) {
    return NextResponse.json({ error: "leadId is required" }, { status: 400 });
  }

  try {
    const lead = await db.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        year: true,
        make: true,
        model: true,
        price: true,
        sellerName: true,
      },
    });

    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    let messages = await db.message.findMany({
      where: { leadId },
      orderBy: { createdAt: "asc" },
    });

    // Seed initial greeting if chat is empty
    if (messages.length === 0) {
      const seller = lead.sellerName || "Seller";
      const carName = [lead.year, lead.make, lead.model].filter(Boolean).join(" ") || "vehicle";
      const greeting = `Hi! Thanks for reaching out regarding my ${carName}. I'm open to dealer offers if the price is right. What questions do you have?`;

      const initialMessage = await db.message.create({
        data: {
          leadId,
          role: "seller",
          content: greeting,
        },
      });

      messages = [initialMessage];
    }

    return NextResponse.json({ messages, sellerName: lead.sellerName });
  } catch (error) {
    console.error("Failed to fetch chat messages:", error);
    return NextResponse.json({ error: "Failed to fetch chat messages" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const member = await requireMember();
  if ("response" in member) return member.response;
  const { db } = member;

  // Each message is a metered Gemini call (with model fallbacks), so throttle it.
  if (!rateLimit(`chat:${clientIp(request.headers)}`, 30, 60 * 1000)) {
    return NextResponse.json({ error: "Too many messages. Try again in a minute." }, { status: 429 });
  }

  let body: { leadId?: string; message?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { leadId, message } = body;

  if (!leadId || typeof leadId !== "string") {
    return NextResponse.json({ error: "leadId is required" }, { status: 400 });
  }

  if (!message || typeof message !== "string" || !message.trim()) {
    return NextResponse.json({ error: "message content is required" }, { status: 400 });
  }

  if (!GEMINI_API_KEY) {
    return NextResponse.json({ error: "Practice chat isn't set up on this server yet." }, { status: 503 });
  }

  // Anyone can open a demo, and each reply costs a call to Gemini.
  if (member.demo && (!rateLimit(`chat-demo:${member.workspaceId}`, DEMO_MESSAGES, DAY_MS) || !rateLimit("chat-demo:all", ALL_DEMO_MESSAGES, DAY_MS))) {
    return NextResponse.json({ error: "That's all the practice messages the demo has for today." }, { status: 429 });
  }

  if (message.length > CHAT_MESSAGE_MAX_LENGTH) {
    return NextResponse.json({ error: `Keep messages under ${CHAT_MESSAGE_MAX_LENGTH} characters.` }, { status: 400 });
  }

  try {
    const lead = await db.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        year: true,
        make: true,
        model: true,
        price: true,
        miles: true,
        city: true,
        state: true,
        sellerName: true,
        listingTitle: true,
      },
    });

    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    // 1. Conversation so far. Read newest first so long chats keep their latest
    // turns, then flipped back into reading order.
    const text = message.trim();
    const recent = await db.message.findMany({
      where: { leadId },
      orderBy: { createdAt: "desc" },
      take: CHAT_CONTEXT_MESSAGES - 1,
    });
    const history = recent.reverse().map((m) => ({
      role: m.role === "user" ? ("user" as const) : ("seller" as const),
      text: m.content,
    }));
    // Gemini wants turns to alternate, starting with the user, so drop the
    // seller's greeting (or a reply whose question fell outside the window).
    const firstUserTurn = history.findIndex((turn) => turn.role === "user");
    const conversation = [
      ...(firstUserTurn === -1 ? [] : history.slice(firstUserTurn)),
      { role: "user" as const, text },
    ];

    // 2. System prompt for Gemini
    const seller = lead.sellerName || "the seller";
    const carTitle = lead.listingTitle || [lead.year, lead.make, lead.model].filter(Boolean).join(" ") || "vehicle";
    const priceText = lead.price ? `$${lead.price.toLocaleString("en-US")}` : "asking price unlisted";
    const milesText = lead.miles ? `${lead.miles.toLocaleString("en-US")} miles` : "mileage unlisted";
    const locationText = [lead.city, lead.state].filter(Boolean).join(", ") || "unlisted location";

    const systemPrompt = `You are roleplaying as ${seller}, who is selling this vehicle:
- Vehicle: ${carTitle}
- Asking Price: ${priceText}
- Mileage: ${milesText}
- Location: ${locationText}

The user chatting with you is a used car buyer / dealership acquisitions manager evaluating or making an offer on your vehicle.
Guidelines:
- Respond realistically as the seller in a natural SMS/text chat tone.
- Be open to reasonable dealer offers, inspection arrangements, or title questions, but do not give the car away for free.
- Keep your response concise (1 to 3 short sentences max).
- Stay in character at all times. Never mention AI, LLMs, or Gemini.`;

    // 3. Generate the reply before saving anything, so a failure leaves no
    // half-finished exchange behind and the buyer can just send again.
    const { reply, timing } = await sellerReply(GEMINI_API_KEY, systemPrompt, conversation);
    const headers = { "Server-Timing": timing };
    if (!reply) {
      return NextResponse.json({ error: "The simulated seller can't reply right now. Please try again in a moment." }, { status: 503, headers });
    }

    // 4. Save both sides together; the explicit times keep their order stable.
    const now = Date.now();
    const [userMessage, sellerMessage] = await db.$transaction([
      db.message.create({ data: { leadId, role: "user", content: text, createdAt: new Date(now) } }),
      db.message.create({ data: { leadId, role: "seller", content: reply, createdAt: new Date(now + 1) } }),
    ]);

    return NextResponse.json({ success: true, userMessage, sellerMessage }, { headers });
  } catch (error) {
    console.error("Error in chat POST route:", error);
    return NextResponse.json({ error: "Failed to process chat message" }, { status: 500 });
  }
}
