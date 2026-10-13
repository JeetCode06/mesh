import type { PollResults } from "@/lib/api/types";

/** Horizontal result bars for a poll, highlighting the viewer's own choice. */
export function PollBars({ results, mine }: { results: PollResults; mine?: number | null }) {
  return (
    <div className="space-y-1.5">
      {results.options.map((o, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span className={`w-32 truncate ${i === mine ? "font-semibold text-text-primary" : "text-text-secondary"}`}>{o.text}</span>
          <span className="flex-1 h-2 rounded-full bg-navy/5 overflow-hidden">
            <span className="block h-full bg-primary rounded-full transition-all" style={{ width: `${o.percentage}%` }} />
          </span>
          <span className="w-16 text-right text-text-primary">
            {o.votes} · {o.percentage}%
          </span>
        </div>
      ))}
    </div>
  );
}
