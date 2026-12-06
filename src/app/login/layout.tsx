import type { Metadata } from "next";
import { connection } from "next/server";
import { AppProviders } from "../providers";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  // Render per request so the proxy's CSP nonce reaches every script.
  await connection();
  return <AppProviders>{children}</AppProviders>;
}
