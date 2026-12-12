// Simple in-memory sliding-window rate limiter.
// Per-instance only, which is fine for a single-container deployment;
// swap for a Redis-backed limiter if the app ever runs multiple replicas.

import { BlockList, isIP } from "node:net";

type Window = { count: number; resetAt: number };

const buckets = new Map<string, Window>();

const CLEANUP_INTERVAL_MS = 60_000;
let lastCleanup = Date.now();

function cleanup(now: number) {
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;
  for (const [key, window] of buckets) {
    if (window.resetAt <= now) buckets.delete(key);
  }
}

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  cleanup(now);

  const window = buckets.get(key);
  if (!window || window.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  window.count += 1;
  return window.count <= limit;
}

// Cloudflare's published edge addresses, as of December 2026: https://www.cloudflare.com/ips/
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
  "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22", "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32",
  "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];
const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [network, prefix] = range.split("/");
  cloudflare.addSubnet(network, Number(prefix), isIP(network) === 6 ? "ipv6" : "ipv4");
}

function isCloudflare(address: string): boolean {
  const family = isIP(address);
  return family !== 0 && cloudflare.check(address, family === 6 ? "ipv6" : "ipv4");
}

/**
 * One internet customer usually gets a whole IPv6 /64, so counting single
 * addresses would hand them a fresh limit for every one of the 2^64.
 */
function limitKey(address: string): string {
  const ipv4 = address.replace(/^::ffff:(?=\d+\.)/i, ""); // IPv4 written as IPv6
  if (isIP(ipv4) !== 6) return ipv4;
  // The URL parser writes every spelling of an address the same way.
  const [head, tail] = new URL(`http://[${address}]`).hostname.slice(1, -1).split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end];
  return `${groups.slice(0, 4).join(":")}::/64`;
}

export function clientIp(headers: Headers | Record<string, string | string[] | undefined>): string {
  const get = (name: string): string | undefined => {
    if (headers instanceof Headers) return headers.get(name) ?? undefined;
    const value = headers[name];
    return Array.isArray(value) ? value[0] : value;
  };

  // The leftmost X-Forwarded-For entries are whatever the client sent, so they
  // can't be trusted for rate limiting. Our reverse proxy (Traefik via Dokploy)
  // appends the address it actually saw, so only the rightmost entry counts.
  const hops = (get("x-forwarded-for") ?? "").split(",").map((hop) => hop.trim()).filter(Boolean);
  const seen = hops.at(-1) ?? get("x-real-ip") ?? "unknown";

  // Behind Cloudflare that address is an edge server shared by many visitors.
  // Cloudflare overwrites CF-Connecting-IP with the real one, but anyone who
  // reaches the server directly could send that header too, so it only counts
  // when the request came from one of Cloudflare's own addresses.
  const visitor = get("cf-connecting-ip");
  return limitKey(visitor && isIP(visitor) && isCloudflare(seen) ? visitor : seen);
}
