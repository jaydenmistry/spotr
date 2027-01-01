"use client";

import { MotionConfig } from "motion/react";
import { SessionProvider } from "@/components/auth/SessionProvider";
import { spring } from "@/lib/motion";

/** reducedMotion="user" drops transforms for people who ask for less motion; fades still play. */
export function MotionSettings({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={spring.smooth}>
      {children}
    </MotionConfig>
  );
}

/** For the signed-in app and login. Marketing pages skip it, so visitors don't load auth or animation code. */
export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <MotionSettings>{children}</MotionSettings>
    </SessionProvider>
  );
}
