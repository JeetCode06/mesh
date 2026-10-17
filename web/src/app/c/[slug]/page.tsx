"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BadgeCheck, MapPin } from "lucide-react";
import { getCollege, type College } from "@/lib/api/colleges";
import { getClubs } from "@/lib/api/clubs";
import { getEvents } from "@/lib/api/events";
import { EventCard } from "@/components/event-card";
import { AchievementList } from "@/components/achievement-list";
import { getCollegeAchievements, type Achievement } from "@/lib/api/showcase";
import type { Club, Event } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** A college's page: its clubs and what's coming up. Open to anyone. */
export default function CollegePage() {
  const { slug } = useParams<{ slug: string }>();
  const [college, setCollege] = useState<College | null | undefined>(undefined);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);

  useEffect(() => {
    getCollege(slug)
      .then((c) => {
        setCollege(c);
        void getClubs(1, 100, c.slug).then((r) => setClubs(r.data)).catch(() => {});
        void getEvents({ college: c.slug, timeframe: "upcoming", limit: 6 }).then((r) => setEvents(r.data)).catch(() => {});
        void getCollegeAchievements(c.slug).then(setAchievements).catch(() => {});
      })
      .catch(() => setCollege(null));
  }, [slug]);

  if (college === undefined) {
    return <main className="flex-1 px-5 py-10"><div className={`mx-auto max-w-2xl h-40 ${card} animate-pulse`} /></main>;
  }
  if (college === null) {
    return (
      <main className="flex-1 flex items-center justify-center px-5 py-16 text-center">
        <div>
          <p className="text-lg font-semibold text-text-primary">No such college on Mesh</p>
          <Link href="/events" className="mt-3 inline-block text-sm font-semibold text-primary">Back to events</Link>
        </div>
      </main>
    );
  }

  const place = [college.city, college.state].filter(Boolean).join(", ") || college.location;
  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-8 pb-6">
        <div className="mx-auto max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/50">{college.short_name}</p>
          <h1 className="mt-1 flex items-center gap-2 text-[26px] font-bold leading-tight tracking-tight text-white">
            {college.name}
            {college.is_verified && <BadgeCheck size={20} className="shrink-0 text-emerald-400" aria-label="Verified" />}
          </h1>
          {place && (
            <p className="mt-1.5 flex items-center gap-1 text-sm text-white/60">
              <MapPin size={14} aria-hidden /> {place}
            </p>
          )}
          {!college.is_verified && (
            <p className="mt-3 text-xs text-white/50">Added by a student; not yet checked by the people who run this Mesh.</p>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-8">
        <section>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Coming up</h2>
          {events.length === 0 ? (
            <p className={`${card} px-4 py-6 text-center text-sm text-text-secondary`}>No public events coming up.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {events.map((e) => <EventCard key={e.id} event={e} />)}
            </div>
          )}
        </section>

        {achievements.length > 0 && (
          <section>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Achievements</h2>
            <div className={`${card} p-4`}>
              <AchievementList achievements={achievements.slice(0, 20)} showClub />
            </div>
          </section>
        )}

        <section>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">
            Clubs{clubs.length > 0 ? ` · ${clubs.length}` : ""}
          </h2>
          {clubs.length === 0 ? (
            <p className={`${card} px-4 py-6 text-center text-sm text-text-secondary`}>No clubs here yet.</p>
          ) : (
            <div className={`${card} divide-y divide-divider`}>
              {clubs.map((c) => (
                <Link key={c.id} href={`/clubs/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-base transition">
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                      {c.name}
                      {c.is_verified && <BadgeCheck size={13} className="text-emerald-600" aria-label="Verified club" />}
                    </span>
                    {c.description && <span className="block truncate text-xs text-text-secondary">{c.description}</span>}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
