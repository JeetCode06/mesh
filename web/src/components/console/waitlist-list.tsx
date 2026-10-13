"use client";

import { useEffect, useState } from "react";
import { getEventWaitlist } from "@/lib/api/waitlist";
import type { WaitlistEntry } from "@/lib/api/types";

/** The queue for a full event. Seats go to the front of the line automatically when someone cancels. */
export function WaitlistList({ eventId }: { eventId: string }) {
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);

  useEffect(() => {
    getEventWaitlist(eventId).then((r) => setEntries(r.data)).catch(() => {});
  }, [eventId]);

  if (entries.length === 0) return null;
  return (
    <section className="pt-2">
      <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
        Waitlist ({entries.length})
      </h2>
      <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider">
        {entries.map((w) => (
          <div key={w.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="w-6 text-text-secondary">{w.position}</span>
            <span className="flex-1 text-text-primary">{w.user?.name ?? "Unknown"}</span>
            <span className="text-xs text-text-secondary">{w.user?.roll_number ?? w.user?.email}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
