"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CalendarDays, Globe2 } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { acceptFestInvite, getFest, inviteFestPartner, removeFestPartner, updateFest, type Fest } from "@/lib/api/fests";
import { getClubs } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { formatTime } from "@/lib/format";
import { festDates } from "@/lib/fest-dates";
import { useToast } from "@/components/toast";
import type { Club } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** A fest: its schedule by day and the clubs running it. Open to anyone once published. */
export default function FestPage() {
  const { id } = useParams<{ id: string }>();
  const { state } = useAuth();
  const { toast } = useToast();
  const [fest, setFest] = useState<Fest | null | undefined>(undefined);

  useEffect(() => {
    if (state.status === "loading") return;
    getFest(id)
      .then(setFest)
      .catch(() => setFest(null));
  }, [id, state.status]);

  async function run(p: Promise<Fest>, done?: string) {
    try {
      setFest(await p);
      if (done) toast(done, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  // Events by the day they start.
  const days = useMemo(() => {
    const map = new Map<string, Fest["events"]>();
    for (const e of fest?.events ?? []) {
      const key = new Date(e.start_time).toDateString();
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return [...map.entries()];
  }, [fest]);

  if (fest === undefined) {
    return <main className="flex-1 px-5 py-10"><div className={`mx-auto max-w-2xl h-48 ${card} animate-pulse`} /></main>;
  }
  if (fest === null) {
    return (
      <main className="flex-1 flex items-center justify-center px-5 py-16 text-center">
        <div>
          <p className="text-lg font-semibold text-text-primary">Fest not found</p>
          <Link href="/fests" className="mt-3 inline-block text-sm font-semibold text-primary">All fests</Link>
        </div>
      </main>
    );
  }

  const invitedMine = fest.partners.filter((p) => p.mine);
  const myAddableClub = fest.can_manage ? fest.host.id : fest.partners.find((p) => p.mine && p.status === "accepted")?.club.id;

  return (
    <main className="flex-1">
      <div className="bg-navy">
        {fest.banner_url && <img src={fest.banner_url} alt="" className="h-48 w-full object-cover opacity-90 sm:h-64" />}
        <div className="mx-auto max-w-2xl px-5 pt-6 pb-6">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/50">
            <CalendarDays size={14} aria-hidden /> {festDates(fest.starts_on, fest.ends_on)}
          </p>
          <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-tight text-white">{fest.name}</h1>
          {fest.tagline && <p className="mt-1 text-sm text-white/70">{fest.tagline}</p>}
          <p className="mt-3 text-sm text-white/60">
            By <Link href={`/clubs/${fest.host.id}`} className="text-white/90 hover:text-white">{fest.host.name}</Link>
            {fest.college && (
              <>
                {" · "}
                <Link href={`/c/${fest.college.slug}`} className="text-white/90 hover:text-white">{fest.college.short_name}</Link>
              </>
            )}
            {fest.partners.some((p) => p.status === "accepted") &&
              ` with ${fest.partners.filter((p) => p.status === "accepted").map((p) => p.club.name).join(", ")}`}
          </p>
          {(fest.can_manage || myAddableClub) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {myAddableClub && (
                <Link href={`/manage/events/new?fest=${fest.id}&club=${myAddableClub}`} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white">
                  Add an event
                </Link>
              )}
              {fest.can_manage && (
                <>
                  <Link href={`/manage/fests/${fest.id}/edit`} className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white">Edit</Link>
                  <button
                    type="button"
                    onClick={() => void run(updateFest(fest.id, { status: fest.status === "published" ? "draft" : "published" }), fest.status === "published" ? "Back to draft." : "Published.")}
                    className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white"
                  >
                    {fest.status === "published" ? "Unpublish" : "Publish"}
                  </button>
                </>
              )}
              {fest.status === "draft" && <span className="rounded-full bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-700">Draft, only organisers see it</span>}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-6">
        {invitedMine.some((p) => p.status === "invited") && (
          <div className={`${card} p-4`}>
            {invitedMine.filter((p) => p.status === "invited").map((p) => (
              <div key={p.club.id} className="flex items-center justify-between gap-3">
                <p className="text-sm text-text-primary">{p.club.name} is invited to be part of this fest.</p>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => void run(acceptFestInvite(fest.id, p.club.id), "You're part of the fest.")} className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white">Accept</button>
                  <button type="button" onClick={() => void run(removeFestPartner(fest.id, p.club.id))} className="text-xs text-text-secondary">Decline</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {fest.description && (
          <section className={`${card} p-4`}>
            <p className="whitespace-pre-line text-sm leading-relaxed text-text-secondary">{fest.description}</p>
          </section>
        )}

        <section>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Schedule</h2>
          {days.length === 0 ? (
            <p className={`${card} px-4 py-6 text-center text-sm text-text-secondary`}>No events announced yet.</p>
          ) : (
            days.map(([day, events]) => (
              <div key={day} className="mb-4">
                <p className="mb-2 text-sm font-semibold text-text-primary">
                  {new Date(day).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
                </p>
                <div className={`${card} divide-y divide-divider`}>
                  {events.map((e) => (
                    <Link key={e.id} href={`/events/${e.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-surface-base transition">
                      <span className="w-16 shrink-0 pt-0.5 text-xs text-text-secondary">{formatTime(e.start_time)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                          {e.title}
                          {e.audience === "open" && <Globe2 size={13} className="text-primary" aria-label="Open to every college" />}
                        </span>
                        <span className="block truncate text-xs text-text-secondary">
                          {e.club?.name}
                          {e.is_online ? " · online" : e.venue ? ` · ${e.venue}` : ""}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>

        {fest.can_manage && <PartnersCard fest={fest} onChange={setFest} />}
      </div>
    </main>
  );
}

/** For the host: partner clubs from any college, and inviting more. */
function PartnersCard({ fest, onChange }: { fest: Fest; onChange: (f: Fest) => void }) {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Club[]>([]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      getClubs(1, 8, undefined, term)
        .then((r) => !cancelled && setFound(r.data))
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  async function run(p: Promise<Fest>, done?: string) {
    try {
      onChange(await p);
      if (done) toast(done, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  const taken = new Set([fest.host.id, ...fest.partners.map((p) => p.club.id)]);
  const options = q.trim().length < 2 ? [] : found.filter((c) => !taken.has(c.id));

  return (
    <section className={`${card} p-4 space-y-3`}>
      <p className="text-sm font-semibold text-text-primary">Partner clubs</p>
      <p className="text-xs text-text-secondary">Clubs from any college. Once they accept, they add their own events to the fest.</p>
      {fest.partners.length > 0 && (
        <ul className="space-y-1.5">
          {fest.partners.map((p) => (
            <li key={p.club.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-text-primary">
                {p.club.name}
                {p.club.college && <span className="text-text-secondary"> · {p.club.college.short_name}</span>}
                <span className="ml-2 text-xs text-text-secondary">{p.status === "accepted" ? "partner" : "invited"}</span>
              </span>
              <button type="button" onClick={() => void run(removeFestPartner(fest.id, p.club.id))} className="text-xs text-text-secondary hover:text-red-600">
                {p.status === "accepted" ? "Remove" : "Withdraw"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Invite a club: search by name"
        className="h-9 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
        aria-label="Search clubs to invite"
      />
      {options.length > 0 && (
        <ul className="divide-y divide-divider rounded-lg border border-divider">
          {options.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 truncate">
                {c.name}
                {c.college && <span className="text-text-secondary"> · {c.college.short_name}</span>}
              </span>
              <button type="button" onClick={() => void run(inviteFestPartner(fest.id, c.id), "Invitation sent.").then(() => setQ(""))} className="shrink-0 rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-white">
                Invite
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
