"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getCalendar } from "@/lib/api/events";
import type { CalendarEvent } from "@/lib/api/types";
import { CollegeScopeSwitch } from "@/components/college-scope-switch";
import { useCollegeScope } from "@/lib/college-scope";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

function monthStart(offset: number) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + offset, 1);
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/**
 * Everything on across campus, by day. Clubs check it before picking a
 * date; members-only events show to members of the clubs running them.
 */
export default function CalendarPage() {
  const [offset, setOffset] = useState(0);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [today, setToday] = useState("");
  const scope = useCollegeScope();

  const from = useMemo(() => monthStart(offset), [offset]);
  const to = useMemo(() => monthStart(offset + 1), [offset]);

  useEffect(() => {
    if (!scope.ready) return;
    let cancelled = false;
    getCalendar(from, to, scope.slug)
      .then((evs) => {
        if (cancelled) return;
        setToday(dayKey(new Date()));
        setEvents(evs);
      })
      .catch(() => !cancelled && setEvents([]));
    return () => {
      cancelled = true;
    };
  }, [from, to, scope.ready, scope.slug]);

  // Group by the day each event starts.
  const days = useMemo(() => {
    const map = new Map<string, { date: Date; events: CalendarEvent[] }>();
    for (const e of events ?? []) {
      const d = new Date(e.start_time);
      const key = dayKey(d);
      if (!map.has(key)) map.set(key, { date: new Date(d.getFullYear(), d.getMonth(), d.getDate()), events: [] });
      map.get(key)!.events.push(e);
    }
    return [...map.entries()];
  }, [events]);

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-text-primary">
            {from.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
          </h1>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOffset((o) => o - 1)} className="h-9 w-9 rounded-full border border-divider text-text-primary" aria-label="Previous month">
              &lsaquo;
            </button>
            {offset !== 0 && (
              <button type="button" onClick={() => setOffset(0)} className="h-9 rounded-full border border-divider px-3 text-sm text-text-primary">
                This month
              </button>
            )}
            <button type="button" onClick={() => setOffset((o) => o + 1)} className="h-9 w-9 rounded-full border border-divider text-text-primary" aria-label="Next month">
              &rsaquo;
            </button>
          </div>
        </div>
        <div className="-mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-secondary">
            {scope.all ? "Events across colleges." : "Every club's events in one place. Check here before picking a date."}
          </p>
          {scope.mine && (
            <CollegeScopeSwitch tone="light" mineLabel={scope.mine.short_name} all={scope.all} onChange={scope.choose} />
          )}
        </div>

        {events === null && <div className={`${card} h-40 animate-pulse`} />}
        {events && days.length === 0 && (
          <div className={`${card} p-6 text-center`}>
            <p className="text-sm text-text-secondary">Nothing on this month yet.</p>
          </div>
        )}

        {days.map(([key, { date, events: list }]) => (
          <section key={key}>
            <h2 className={`text-xs font-semibold uppercase tracking-wider mb-2 ${key === today ? "text-primary" : "text-text-secondary"}`}>
              {key === today ? "Today · " : ""}
              {date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}
            </h2>
            <div className={`${card} divide-y divide-divider`}>
              {list.map((e) => (
                <Link key={e.id} href={`/events/${e.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-surface-base transition">
                  <span className="w-16 shrink-0 text-xs text-text-secondary pt-0.5">{time(e.start_time)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-text-primary truncate">{e.title}</span>
                    <span className="block text-xs text-text-secondary truncate">
                      {e.club.name}
                      {scope.all && e.college ? ` · ${e.college.short_name}` : ""}
                      {e.venue ? ` · ${e.venue}` : e.is_online ? " · online" : ""}
                      {e.visibility === "members" ? " · members only" : ""}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
