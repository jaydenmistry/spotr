// @vitest-environment node

import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.hoisted(() => {
  process.env.GEMINI_API_KEY = "test-key";
});
vi.mock("@/lib/rateLimit", () => ({ rateLimit: vi.fn(() => true), clientIp: () => "test-ip" }));

import { prisma } from "@/lib/db/prisma";
import { GET, POST } from "./route";

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(() => Promise.resolve({ user: { email: "admin@spotr.com" } })),
}));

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
/** What the model was sent, minus the two opening instruction turns. */
const sentToModel = () => JSON.parse(gemini.mock.calls[0][1].body).contents.slice(2).map((turn: { parts: { text: string }[] }) => turn.parts[0].text);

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
    const turns = sentToModel();
    expect(turns.at(-1)).toBe("What's the lowest you'd take?");
    expect(turns.at(-2)).toBe("turn 30");
    expect(turns).toHaveLength(12);
    expect(turns[0]).toBe("turn 20");
  });

  it("reports a failed reply instead of inventing one, and saves nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    gemini.mockResolvedValue(new Response("{}", { status: 500 }));
    const res = await send("Hello?");
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/can't reply right now/);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });
});
