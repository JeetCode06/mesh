"use client";

import { useId } from "react";

/**
 * An on/off setting: a label, an optional line of explanation, and a switch.
 * The whole row is clickable.
 */
export function Switch({
  label,
  hint,
  on,
  onChange,
  boxed = false,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
  /** Draw a bordered card around the row. */
  boxed?: boolean;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer items-center justify-between gap-4 ${
        boxed ? "rounded-xl border border-divider px-4 py-3.5 transition hover:border-primary/40" : ""
      }`}
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-text-primary">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-text-secondary">{hint}</span>}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 ${
          on ? "bg-primary" : "bg-navy/15"
        }`}
      >
        <span
          aria-hidden
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm ring-1 ring-black/5 transition-transform duration-200 ${
            on ? "translate-x-[22px]" : "translate-x-0.5"
          }`}
        />
      </button>
    </label>
  );
}
