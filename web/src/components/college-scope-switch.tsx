"use client";

/** "NITC | All colleges": which colleges a list shows. */
export function CollegeScopeSwitch({
  mineLabel,
  all,
  onChange,
  tone = "dark",
}: {
  mineLabel: string;
  all: boolean;
  onChange: (all: boolean) => void;
  /** "dark" for the navy page headers, "light" on the page background. */
  tone?: "dark" | "light";
}) {
  const dark = tone === "dark";
  const option = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-semibold transition ${
      active
        ? dark
          ? "bg-white text-navy"
          : "bg-surface-card text-text-primary shadow-sm"
        : dark
          ? "text-white/70 hover:text-white"
          : "text-text-secondary hover:text-text-primary"
    }`;
  return (
    <div className={`inline-flex rounded-full p-0.5 ${dark ? "bg-white/10" : "bg-navy/5"}`} role="group" aria-label="Which colleges">
      <button type="button" aria-pressed={!all} onClick={() => onChange(false)} className={option(!all)}>
        {mineLabel}
      </button>
      <button type="button" aria-pressed={all} onClick={() => onChange(true)} className={option(all)}>
        All colleges
      </button>
    </div>
  );
}
