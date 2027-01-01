import NextAuth from "next-auth";
import type { NextRequest } from "next/server";
import { checkSession, sessionCheckFailed } from "@/lib/auth";

async function handler(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  const { result, failed } = await checkSession<Response>((options) => NextAuth(request, context, options));
  // NextAuth's own answer would clear the cookie. Without it, they're still signed in once the check works again.
  return failed ? sessionCheckFailed() : result;
}

export { handler as GET, handler as POST };
