"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Slides list items to their new places when `order` changes, instead of
 * letting them jump. Each child needs a `data-flip` key. If the order changes
 * again mid-slide, items continue from where they are on screen.
 */
export function useFlip<T extends HTMLElement>(order: string) {
  const listRef = useRef<T>(null);
  const tops = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const items = Array.from(listRef.current?.children ?? []) as HTMLElement[];
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    for (const item of items) {
      const key = item.dataset.flip ?? "";
      const top = item.offsetTop;
      const previous = tops.current.get(key);
      tops.current.set(key, top);
      if (reduceMotion || previous === undefined || previous === top || !item.animate) continue;

      const running = item.getAnimations().find((animation) => animation.id === "flip");
      const offset = running ? new DOMMatrixReadOnly(getComputedStyle(item).transform).m42 : 0;
      running?.cancel();
      item.animate([{ transform: `translateY(${previous + offset - top}px)` }, { transform: "none" }], {
        id: "flip",
        duration: 480,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
    }
  }, [order]);

  return listRef;
}
