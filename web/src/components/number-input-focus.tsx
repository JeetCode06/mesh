"use client";

import { useEffect } from "react";

/**
 * Clicking into a number field selects what's there, so typing replaces a
 * default like 0 instead of producing 0500.
 */
export function NumberInputFocus() {
  useEffect(() => {
    function onFocus(e: FocusEvent) {
      const el = e.target;
      if (el instanceof HTMLInputElement && el.type === "number") {
        // After the click has placed the caret.
        requestAnimationFrame(() => el.select());
      }
    }
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
  return null;
}
