"use client";

import { useSyncExternalStore } from "react";
import { useMeta } from "@/lib/meta/meta-context";

const KEY = "mesh:college-scope";
const CHANGED = "mesh:college-scope-changed";

// The choice lives in localStorage; pages re-render when it changes.
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readAll(): boolean {
  try {
    return localStorage.getItem(KEY) === "all";
  } catch {
    return false; // storage unavailable (private windows): own college
  }
}

/**
 * Whether lists show the viewer's own college or every college. Defaults to
 * their own; the choice is remembered in this browser. Gives the college slug
 * to filter by (undefined means every college) and a way to change it.
 */
export function useCollegeScope() {
  const meta = useMeta();
  const mine = meta?.college ?? null;
  const all = useSyncExternalStore(subscribe, readAll, () => false);

  function choose(showAll: boolean) {
    try {
      localStorage.setItem(KEY, showAll ? "all" : "mine");
    } catch {
      // Not remembered.
    }
    window.dispatchEvent(new Event(CHANGED));
  }

  return {
    /** The viewer's college, if they have one. */
    mine,
    /** Showing every college (always, for someone without a college). */
    all: all || !mine,
    /** Filter value for API calls. */
    slug: all || !mine ? undefined : mine.slug,
    choose,
    /** False until meta has loaded, so pages don't fetch twice. */
    ready: meta !== null,
  };
}
