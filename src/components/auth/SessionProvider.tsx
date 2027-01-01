"use client";

import { useEffect, useMemo, useState } from "react";
import type { Session } from "next-auth";
import { SessionContext, type SessionContextValue } from "next-auth/react";

/** How long until it asks again after a failed check, then after the next. The last one repeats. */
const RETRY_MS = [2_000, 5_000, 15_000, 30_000];
/** Long enough for a busy server or a slow connection. Past this, the answer isn't coming. */
const TIMEOUT_MS = 20_000;
/** Where NextAuth's signIn() and signOut() leave word for other tabs. */
const TABS_KEY = "nextauth.message";

/** Who's signed in, or null if nobody is. When there's no telling it throws, where NextAuth's getSession() would say nobody. */
export async function readSession(): Promise<Session | null> {
  const response = await fetch("/api/auth/session", { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`The session check answered ${response.status}`);
  const session = await response.json();
  return session.user ? session : null;
}

/** Someone may have just signed in here. NextAuth only tells other tabs about signing out. */
function tellOtherTabs() {
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify({ event: "session", data: { trigger: "getSession" }, timestamp: Date.now() }));
  } catch {
    // Not every private window allows it. They'll ask again once someone looks at them.
  }
}

/**
 * Stands in for NextAuth's own provider, which takes a check that failed for
 * being signed out. Losing the wifi for a second would send people to the login
 * page, even though their session still works. This one keeps what it last knew
 * and asks again. useSession() reads from it the same way.
 *
 * It doesn't notice signIn() in its own tab, so whatever signs someone in has to
 * end on a page with a provider of its own, as all of them do.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  /** Undefined until the first answer. */
  const [session, setSession] = useState<Session | null>();

  useEffect(() => {
    let latest = 0;
    let failures = 0;
    let first = true;
    let retry: ReturnType<typeof setTimeout>;

    const check = async () => {
      clearTimeout(retry);
      const turn = ++latest;
      const answer = await readSession().catch(() => undefined);
      // Someone asked again in the meantime, or the page is gone.
      if (turn !== latest) return;
      if (answer === undefined) {
        retry = setTimeout(check, RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]);
        failures += 1;
      } else {
        if (first && answer) tellOtherTabs();
        first = false;
        failures = 0;
        setSession(answer);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onStorage = ({ key }: StorageEvent) => {
      if (key === TABS_KEY) void check();
    };

    void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    window.addEventListener("storage", onStorage);
    return () => {
      latest = -1;
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const value = useMemo<SessionContextValue>(() => {
    // Part of NextAuth's type. Spotr never changes a session from the browser.
    const update = async () => session ?? null;
    return session ? { data: session, status: "authenticated", update } : { data: null, status: session === null ? "unauthenticated" : "loading", update };
  }, [session]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
