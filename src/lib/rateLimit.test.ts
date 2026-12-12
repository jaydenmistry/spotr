import { describe, expect, it } from "vitest";
import { clientIp, rateLimit } from "./rateLimit";

describe("clientIp", () => {
  it("uses the rightmost X-Forwarded-For hop (the one our proxy appended)", () => {
    const headers = new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 203.0.113.7" });
    expect(clientIp(headers)).toBe("203.0.113.7");
  });

  it("can't be spoofed by prepending fake hops", () => {
    const spoofed = new Headers({ "x-forwarded-for": "9.9.9.9, 203.0.113.7" });
    const honest = new Headers({ "x-forwarded-for": "203.0.113.7" });
    expect(clientIp(spoofed)).toBe(clientIp(honest));
  });

  it("tells visitors apart behind Cloudflare, where they share an edge address", () => {
    const through = (visitor: string) => new Headers({ "x-forwarded-for": "172.70.34.12", "cf-connecting-ip": visitor });
    expect(clientIp(through("198.51.100.20"))).toBe("198.51.100.20");
    expect(clientIp(through("2001:db8:0:1::7"))).not.toBe(clientIp(through("2001:db8:0:2::7")));
    expect(clientIp(new Headers({ "x-forwarded-for": "2a06:98c0:3600::103", "cf-connecting-ip": "198.51.100.21" }))).toBe("198.51.100.21");
  });

  it("counts a whole IPv6 network as one visitor, however it's written", () => {
    const from = (address: string) => clientIp(new Headers({ "x-forwarded-for": address }));
    expect(from("2001:db8:a:b:1:2:3:4")).toBe("2001:db8:a:b::/64");
    expect(from("2001:0DB8:000A:000b::9")).toBe("2001:db8:a:b::/64");
    expect(from("2001:db8::7")).toBe("2001:db8:0:0::/64");
    expect(from("::1")).toBe("0:0:0:0::/64");
    expect(from("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("ignores a Cloudflare header sent by someone who isn't Cloudflare", () => {
    const direct = new Headers({ "x-forwarded-for": "203.0.113.7", "cf-connecting-ip": "198.51.100.20" });
    expect(clientIp(direct)).toBe("203.0.113.7");
  });

  it("ignores a malformed Cloudflare header", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "172.70.34.12", "cf-connecting-ip": "nonsense" }))).toBe("172.70.34.12");
  });

  it("falls back to X-Real-IP, then unknown", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientIp({})).toBe("unknown");
  });

  it("reads plain header objects (NextAuth authorize)", () => {
    expect(clientIp({ "x-forwarded-for": ["10.0.0.1, 10.0.0.2"] })).toBe("10.0.0.2");
  });
});

describe("rateLimit", () => {
  it("allows up to the limit within a window", () => {
    const key = `test-${Math.random()}`;
    expect([1, 2, 3].map(() => rateLimit(key, 2, 60_000))).toEqual([true, true, false]);
  });
});
