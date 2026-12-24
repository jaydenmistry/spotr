import type { Instrumentation } from "next";
import { SENTRY_OPTIONS } from "@/lib/monitoring";

const dsn = process.env.SENTRY_DSN;

const HOUR_MS = 60 * 60 * 1000;

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // The privacy policy says demos are gone after a day, visitors or not.
    const { deleteExpiredDemos } = await import("@/lib/demo");
    const clear = () => deleteExpiredDemos().catch((error) => console.error("Clearing expired demos failed:", error));
    void clear();
    setInterval(clear, HOUR_MS).unref();
  }

  if (!dsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init({ dsn, ...SENTRY_OPTIONS });
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!dsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(error, request, context);
};
