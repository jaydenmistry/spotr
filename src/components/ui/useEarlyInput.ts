"use client";

import { useEffect, useEffectEvent, useRef } from "react";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * Someone can fill in a field or move a slider while the page's scripts are
 * still loading, and Firefox puts back what was there before a reload. It stays
 * on screen, but React never hears about it and carries on with the value it
 * started with. This reads every field in the container once React is listening.
 *
 * Anything the server draws with a `value` needs it, until React does this
 * itself (its experimental build already does). A form needs `method="dialog"`
 * too. Outside a dialog that does nothing, so pressing Enter early can't reload
 * the page and lose what was typed.
 */
export function useEarlyInput<Container extends HTMLElement>(read: (field: Field) => void) {
  const container = useRef<Container>(null);
  const readField = useEffectEvent(read);
  useEffect(() => {
    container.current?.querySelectorAll<Field>("input, select, textarea").forEach((field) => readField(field));
  }, []);
  return container;
}
