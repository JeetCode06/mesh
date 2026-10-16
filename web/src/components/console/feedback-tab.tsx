"use client";

import { useEffect, useState } from "react";
import { getEventFeedback } from "@/lib/api/feedback";
import { extractErrorMessage } from "@/lib/api/client";
import type { EventFeedbackSummary } from "@/lib/api/types";
import { Star } from "lucide-react";
import { Stars } from "@/components/stars";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** Anonymous ratings from people who were checked in. */
export function FeedbackTab({ eventId }: { eventId: string }) {
  const [data, setData] = useState<EventFeedbackSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getEventFeedback(eventId).then(setData).catch((err) => setError(extractErrorMessage(err)));
  }, [eventId]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <div className={`${card} h-24 animate-pulse`} />;

  const max = Math.max(1, ...data.distribution);

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Attendees who were checked in can rate the event from its page. Ratings are anonymous.
      </p>
      <div className={`${card} p-4 flex flex-wrap items-center gap-6`}>
        <div>
          <p className="text-xs text-text-secondary">Average</p>
          <p className="text-3xl font-bold text-text-primary">{data.avg_rating ?? "–"}</p>
          <p className="text-xs text-text-secondary">
            {data.count} rating{data.count === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex-1 min-w-48 space-y-1">
          {[5, 4, 3, 2, 1].map((r) => {
            const n = data.distribution[r - 1] ?? 0;
            return (
              <div key={r} className="flex items-center gap-2 text-xs">
                <span className="w-8 inline-flex items-center gap-0.5 text-text-secondary">{r}<Star size={11} fill="currentColor" aria-hidden /></span>
                <span className="flex-1 h-2 rounded-full bg-navy/5 overflow-hidden">
                  <span className="block h-full bg-primary rounded-full" style={{ width: `${(n / max) * 100}%` }} />
                </span>
                <span className="w-6 text-right text-text-primary">{n}</span>
              </div>
            );
          })}
        </div>
      </div>
      {data.feedbacks.filter((f) => f.comment).length > 0 && (
        <div className={`${card} divide-y divide-divider`}>
          {data.feedbacks
            .filter((f) => f.comment)
            .map((f) => (
              <div key={f.id} className="px-4 py-3">
                <Stars rating={f.rating} size={12} />
                <p className="mt-1 text-sm text-text-primary whitespace-pre-line">{f.comment}</p>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
