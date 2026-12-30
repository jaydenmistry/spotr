// The public half of a one-time link: what it's for, and using it. Invites and
// password resets each plug in their own two functions from src/lib/team.ts.
// The token always travels in a POST body, never in a URL that gets logged.
import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/jsonBody";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { teamErrorResponse } from "@/lib/team";

const MINUTE_MS = 60 * 1000;

export function openRoute(open: (token: string) => Promise<unknown>) {
  return async (request: Request) => {
    if (!rateLimit(`link-open:${clientIp(request.headers)}`, 60, 10 * MINUTE_MS)) {
      return NextResponse.json({ error: "Too many tries. Please wait a few minutes." }, { status: 429 });
    }
    const read = await readJsonBody(request);
    if ("response" in read) return read.response;
    try {
      return NextResponse.json(await open(String(read.body.token ?? "")));
    } catch (error) {
      return teamErrorResponse(error, "opening a one-time link");
    }
  };
}

/** The link is the proof of who they are, so it only works once. */
export function acceptRoute(accept: (token: string, password: string) => Promise<unknown>) {
  return async (request: Request) => {
    // Roomy enough for a whole desk joining from one office.
    if (!rateLimit(`link-accept:${clientIp(request.headers)}`, 30, 15 * MINUTE_MS)) {
      return NextResponse.json({ error: "Too many tries. Please wait 15 minutes." }, { status: 429 });
    }
    const read = await readJsonBody(request);
    if ("response" in read) return read.response;
    const { token, password } = read.body;
    try {
      return NextResponse.json(await accept(String(token ?? ""), typeof password === "string" ? password : ""), { status: 201 });
    } catch (error) {
      return teamErrorResponse(error, "using a one-time link");
    }
  };
}
