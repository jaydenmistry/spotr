import { NextResponse } from "next/server";

const MAX_BODY_BYTES = 8 * 1024;

/** The JSON a stranger sent, or the response that turns it away. Public routes only need small ones. */
export async function readJsonBody(request: Request): Promise<{ body: Record<string, unknown> } | { response: NextResponse }> {
  const tooLarge = () => ({ response: NextResponse.json({ error: "Request too large" }, { status: 413 }) });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return tooLarge();
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return tooLarge();
    const body: unknown = JSON.parse(raw);
    return { body: body && typeof body === "object" ? (body as Record<string, unknown>) : {} };
  } catch {
    return { response: NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }) };
  }
}
