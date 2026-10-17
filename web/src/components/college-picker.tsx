"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, X } from "lucide-react";
import { searchColleges, type College } from "@/lib/api/colleges";

export type PickedCollege = Pick<College, "id" | "slug" | "short_name" | "name">;

/** Search colleges on Mesh and pick several; `exclude` hides some (e.g. your own). */
export function CollegePicker({
  value,
  onChange,
  exclude = [],
}: {
  value: PickedCollege[];
  onChange: (colleges: PickedCollege[]) => void;
  exclude?: string[];
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<College[]>([]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      searchColleges(term)
        .then((r) => !cancelled && setResults(r))
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  const picked = new Set(value.map((c) => c.id));
  const shown = q.trim().length < 2 ? [] : results.filter((c) => !picked.has(c.id) && !exclude.includes(c.id)).slice(0, 6);

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-text-primary">
              {c.short_name}
              <button type="button" aria-label={`Remove ${c.name}`} onClick={() => onChange(value.filter((v) => v.id !== c.id))} className="text-text-secondary hover:text-red-600">
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search colleges by name"
        className="h-10 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
        aria-label="Search colleges"
      />
      {shown.length > 0 && (
        <ul className="divide-y divide-divider rounded-lg border border-divider">
          {shown.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onChange([...value, { id: c.id, slug: c.slug, short_name: c.short_name, name: c.name }]);
                  setQ("");
                }}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-base"
              >
                <span className="min-w-0 truncate">
                  {c.name} <span className="text-text-secondary">· {c.short_name}</span>
                </span>
                {c.is_verified && <BadgeCheck size={14} className="shrink-0 text-emerald-600" aria-label="Verified" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && shown.length === 0 && (
        <p className="text-xs text-text-secondary">No college matches. Colleges join Mesh when a student signs in.</p>
      )}
    </div>
  );
}
