import type { Metadata } from "next";
import { connection } from "next/server";
import { AppProviders } from "../providers";

export const metadata: Metadata = {
  title: "Set a new password",
  description: "Set a new password for your Spotr account.",
  robots: { index: false },
};

export default async function ResetLayout({ children }: { children: React.ReactNode }) {
  // Render per request so the proxy's CSP nonce reaches every script.
  await connection();
  return <AppProviders>{children}</AppProviders>;
}
