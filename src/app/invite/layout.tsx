import type { Metadata } from "next";
import { connection } from "next/server";
import { AppProviders } from "../providers";

export const metadata: Metadata = {
  title: "Join your team",
  description: "Set a password to join your team on Spotr.",
  robots: { index: false },
};

export default async function InviteLayout({ children }: { children: React.ReactNode }) {
  // Render per request so the proxy's CSP nonce reaches every script.
  await connection();
  return <AppProviders>{children}</AppProviders>;
}
