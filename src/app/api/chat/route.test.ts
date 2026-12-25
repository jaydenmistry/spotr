// @vitest-environment node

import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.hoisted(() => {
  process.env.GEMINI_API_KEY = "test-key";
});
vi.mock("@/lib/rateLimit", () => ({ rateLimit: vi.fn(() => true), clientIp: () => "test-ip" }));

import { prisma } from "@/lib/db/prisma";
import { GET, POST } from "./route";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(() => Promise.resolve({ user: { id: "u1", email: "admin@spotr.com", workspaceId: "w1" } })),
}));

vi.mock("@/lib/db/workspaceDb", async () => {
  const { prisma } = await import("@/lib/db/prisma");
  return { workspaceDb: () => prisma };
});
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    lead: {
      findUnique: vi.fn((args) => {
        if (args.where.id === "lead-1") {
          return Promise.resolve({
            id: "lead-1",
            year: 2021,
            make: "Porsche",
            model: "911",
            price: 120000,
            miles: 15000,
            city: "Atlanta",
            state: "GA",
            sellerName: "Alex Dealer",
            listingTitle: "2021 Porsche 911",
          });
        }
        return Promise.resolve(null);
      }),
    },
    message: {
      findMany: vi.fn(() => Promise.resolve([])),
      create: vi.fn((args) =>
        Promise.resolve({
          id: "msg-" + Math.random(),
          createdAt: new Date().toISOString(),
          ...args.data,
        })
      ),
    },
    $transaction: vi.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  },
}));

const gemini = vi.fn();
const reply = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
const sentToModel = (): { system_instruction: { parts: { text: string }[] }; contents: { role: string; parts: { text: string }[] }[] } =>
  JSON.parse(gemini.mock.calls[0][1].body);

const send = (message: string) =>
  POST(new Request("http://localhost:3000/api/chat", { method: "POST", body: JSON.stringify({ leadId: "lead-1", message }) }));

describe("Chat API Route (/api/chat)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gemini.mockResolvedValue(reply("It's still here. Want to come see it?"));
    vi.stubGlobal("fetch", gemini);
  });

  it("GET /api/chat returns lead messages or creates initial greeting", async () => {
    const req = new Request("http://localhost:3000/api/chat?leadId=lead-1");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.messages).toBeDefined();
    expect(data.sellerName).toBe("Alex Dealer");
  });

  it("GET /api/chat returns 404 for non-existent lead", async () => {
    const req = new Request("http://localhost:3000/api/chat?leadId=unknown-lead");
    const res = await GET(req);
    expect(res.status).toBe(404);
  });

  it("saves the message and the reply together, in order", async () => {
    const res = await send("Hi, is this car still available?");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.userMessage.content).toBe("Hi, is this car still available?");
    expect(data.sellerMessage.content).toBe("It's still here. Want to come see it?");
    expect(Date.parse(data.sellerMessage.createdAt)).toBeGreaterThan(Date.parse(data.userMessage.createdAt));
  });

  it("keeps the newest turns in a long conversation, ending with the new message", async () => {
    const history = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "user" : "seller", content: `turn ${i + 1}`, createdAt: new Date(i) }));
    (prisma.message.findMany as Mock).mockImplementation(async ({ orderBy, take }) =>
      (orderBy.createdAt === "desc" ? [...history].reverse() : history).slice(0, take)
    );
    await send("What's the lowest you'd take?");
    const { contents } = sentToModel();
    const turns = contents.map((turn) => turn.parts[0].text);
    expect(turns.at(-1)).toBe("What's the lowest you'd take?");
    expect(turns).toEqual([...Array.from({ length: 11 }, (_, i) => `turn ${i + 20}`), "What's the lowest you'd take?"]);
  });

  it("sends alternating turns that start with the buyer, with the instructions kept apart", async () => {
    const saved = [["seller", "Hi, I'm selling the 911."], ["user", "Still available?"], ["seller", "It is."]];
    (prisma.message.findMany as Mock).mockResolvedValue(saved.map(([role, content], i) => ({ role, content, createdAt: new Date(i) })).reverse());
    await send("Any accidents?");
    const { contents, system_instruction } = sentToModel();
    expect(contents.map((turn) => turn.role)).toEqual(["user", "model", "user"]);
    expect(contents[0].parts[0].text).toBe("Still available?");
    expect(system_instruction.parts[0].text).toContain("You are roleplaying as");
  });

  it("asks the quickest model, and won't wait forever for it", async () => {
    const res = await send("Hello?");
    expect(gemini).toHaveBeenCalledOnce();
    const [url, request] = gemini.mock.calls[0];
    expect(url).toContain("/gemini-3.5-flash-lite:generateContent");
    expect(request.signal).toBeInstanceOf(AbortSignal);
    expect(res.headers.get("server-timing")).toMatch(/^gemini-3\.5-flash-lite;dur=\d+;desc="ok"$/);
  });

  it.each([
    ["refuses", "HTTP 429", () => Promise.resolve(new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), { status: 429 }))],
    ["takes too long", "timeout", () => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError"))],
    ["answers with nothing", "failed", () => Promise.resolve(new Response("{}"))],
  ])("asks the next model when the first one %s, and says so in the timing", async (_, reason, first) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    gemini.mockImplementationOnce(first);
    const res = await send("Hello?");
    expect((await res.json()).sellerMessage.content).toBe("It's still here. Want to come see it?");
    expect(gemini.mock.calls[1][0]).toContain("/gemini-3.6-flash:generateContent");
    expect(res.headers.get("server-timing")).toMatch(new RegExp(`^gemini-3\\.5-flash-lite;dur=\\d+;desc="${reason}", gemini-3\\.6-flash;dur=\\d+;desc="ok"$`));
    expect(JSON.stringify(warn.mock.calls)).not.toContain("test-key");
  });

  it("reports a failed reply instead of inventing one, and saves nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    gemini.mockResolvedValue(new Response("{}", { status: 500 }));
    const res = await send("Hello?");
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/can't reply right now/);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });
});
