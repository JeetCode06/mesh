"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getEvents, type EventsQuery } from "@/lib/api/events";
import { getFollowedClubs } from "@/lib/api/clubs";
import { EventCard } from "@/components/event-card";
import { CollegeScopeSwitch } from "@/components/college-scope-switch";
import { useCollegeScope } from "@/lib/college-scope";
import { INDIAN_STATES } from "@/lib/india";
import { getFests, type FestSummary } from "@/lib/api/fests";
import { FestCard } from "@/components/fest-card";
import type { Event } from "@/lib/api/types";

const TIMEFRAMES = [
  { label: "All", value: undefined },
  { label: "Today", value: "today" },
  { label: "This week", value: "this_week" },
  { label: "This month", value: "this_month" },
  { label: "Upcoming", value: "upcoming" },
] as const;

type Timeframe = EventsQuery["timeframe"];

export default function EventsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const [events, setEvents] = useState<Event[]>([]);
  const [followedClubIds, setFollowedClubIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [timeframe, setTimeframe] = useState<Timeframe>(undefined);
  const [search, setSearch] = useState("");
  const scope = useCollegeScope();
  // Across colleges: only events open to everyone, and/or one state.
  const [openOnly, setOpenOnly] = useState(false);
  const [region, setRegion] = useState("");
  const [fests, setFests] = useState<FestSummary[]>([]);

  useEffect(() => {
    if (!scope.ready) return;
    getFests({ college: scope.slug })
      .then((f) => setFests(f.slice(0, 4)))
      .catch(() => setFests([]));
  }, [scope.ready, scope.slug]);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getFollowedClubs()
      .then((clubs) => setFollowedClubIds(new Set(clubs.map((c) => c.id))))
      .catch(() => {});
  }, [state.status]);

  useEffect(() => {
    if (state.status !== "authenticated" || !scope.ready) return;
    getEvents({
      timeframe,
      limit: 50,
      college: scope.slug,
      ...(scope.all ? { open: openOnly, state: region || undefined } : {}),
    })
      .then((result) => setEvents(result.data))
      .catch(() => setEvents([]))
      .finally(() => setLoading(false));
  }, [state.status, timeframe, scope.ready, scope.slug, scope.all, openOnly, region]);

  const filtered = useMemo(() => {
    if (!search.trim()) return events;
    const q = search.toLowerCase();
    return events.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.club.name.toLowerCase().includes(q) ||
        e.venue?.toLowerCase().includes(q),
    );
  }, [events, search]);

  const forYou = useMemo(
    () => filtered.filter((e) => followedClubIds.has(e.club_id)),
    [filtered, followedClubIds],
  );

  const allOthers = filtered;

  return (
    <main className="flex-1">
      {/* Page header */}
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-[26px] font-bold text-white leading-tight tracking-tight">Events</h1>
              <p className="mt-1 text-sm text-white/50">
                {scope.all ? "What's happening across colleges" : `What's happening at ${scope.mine?.short_name}`}
              </p>
            </div>
            {scope.mine && (
              <CollegeScopeSwitch
                mineLabel={scope.mine.short_name}
                all={scope.all}
                onChange={(all) => {
                  setLoading(true);
                  scope.choose(all);
                }}
              />
            )}
          </div>

          {/* Across colleges: open to everyone, by state */}
          {scope.all && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={openOnly}
                onClick={() => {
                  setLoading(true);
                  setOpenOnly((v) => !v);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${openOnly ? "bg-primary text-white" : "bg-white/10 text-white/70 hover:bg-white/20"}`}
              >
                Open to everyone
              </button>
              <select
                value={region}
                onChange={(e) => {
                  setLoading(true);
                  setRegion(e.target.value);
                }}
                aria-label="State"
                className="h-8 rounded-full border-0 bg-white/10 px-3 text-xs text-white outline-none"
              >
                <option value="" className="text-text-primary">All of India</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s} className="text-text-primary">
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Timeframe filter */}
          <div className="mt-5 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {TIMEFRAMES.map(({ label, value }) => (
              <button
                key={label}
                onClick={() => {
                  setLoading(true);
                  setSearch("");
                  setTimeframe(value);
                }}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                  timeframe === value
                    ? "bg-primary text-white"
                    : "bg-white/10 text-white/70 hover:bg-white/20"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Search bar */}
      <div className="bg-surface-card border-b border-divider px-5 py-3">
        <div className="mx-auto max-w-2xl">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events, clubs, venues..."
            className="w-full h-10 rounded-xl bg-surface-base border border-divider px-4 text-sm text-text-primary placeholder:text-text-secondary outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
          />
        </div>
      </div>

      {/* Event list */}
      <div className="mx-auto max-w-2xl px-5 py-6">
        {fests.length > 0 && !search && (
          <section className="mb-6">
            <div className="mb-3 flex items-baseline justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Fests coming up</p>
              <Link href="/fests" className="text-xs font-semibold text-primary">All fests</Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {fests.map((f) => <FestCard key={f.id} fest={f} />)}
            </div>
          </section>
        )}
        {loading ? (
          <div className="flex flex-col gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl bg-surface-card h-64 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-lg font-semibold text-text-primary">
              {search ? "No results" : "No events found"}
            </p>
            <p className="mt-1 text-sm text-text-secondary">
              {search ? `Nothing matches "${search}".` : "Try a different timeframe filter."}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {forYou.length > 0 && (
              <section>
                <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">
                  For you
                </p>
                <div className="flex flex-col gap-4">
                  {forYou.map((event) => (
                    <EventCard key={event.id} event={event} showCollege={scope.all} />
                  ))}
                </div>
              </section>
            )}
            <section>
              {forYou.length > 0 && (
                <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">
                  All events
                </p>
              )}
              <div className="flex flex-col gap-4">
                {allOthers.map((event) => (
                  <EventCard key={event.id} event={event} showCollege={scope.all} />
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
