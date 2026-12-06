import type { Metadata } from "next";
import { connection } from "next/server";
import { SITE_NAME } from "@/lib/site";
import { AppProviders } from "../providers";
import { DashboardShell } from "./DashboardShell";

// The template has to be repeated here, or the pages below lose the site name.
export const metadata: Metadata = { title: { default: "Pipeline", template: `%s | ${SITE_NAME}` } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Render per request so the proxy's CSP nonce reaches every script.
  await connection();
  return (
    <AppProviders>
      <DashboardShell>{children}</DashboardShell>
    </AppProviders>
  );
}
