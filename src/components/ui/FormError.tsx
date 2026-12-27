"use client";

import { AnimatePresence, motion } from "motion/react";
import { spring } from "@/lib/motion";

/** What went wrong with a form as a whole, read out as soon as it appears. */
export function FormError({ id, message }: { id?: string; message?: string | null }) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.p
          id={id}
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={spring.snappy}
          style={{ overflow: "hidden", fontSize: 13, fontWeight: 500, color: "var(--red)" }}
        >
          <span style={{ display: "block", overflowWrap: "anywhere", padding: "10px 14px", borderRadius: "var(--radius-md)", background: "rgba(var(--red-rgb), 0.1)" }}>{message}</span>
        </motion.p>
      )}
    </AnimatePresence>
  );
}
