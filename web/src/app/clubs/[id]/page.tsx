"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getClub, isFollowingClub, followClub, unfollowClub, getFollowerCount, getClubEvents, joinClub, leaveClub, getMyMembership } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { EventCard } from "@/components/event-card";
import type { ClubDetail, Event } from "@/lib/api/types";

export default function ClubDetailPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [club, setClub] = useState<ClubDetail | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [following, setFollowing] = useState<boolean>(false);
  const [followerCount, setFollowerCount] = useState<number>(0);
  const [membership, setMembership] = useState<{ role: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [followLoading, setFollowLoading] = useState(false);
  const [joinLoading, setJoinLoading] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (!id || state.status !== "authenticated") return;
    Promise.all([
      getClub(id),
      isFollowingClub(id).catch(() => false),
      getFollowerCount(id).catch(() => 0),
      getClubEvents(id).catch(() => ({ data: [] })),
      getMyMembership(id).catch(() => null),
    ]).then(([c, f, count, evs, mem]) => {
      setClub(c);
      setFollowing(f);
      setFollowerCount(count);
      setEvents(evs.data);
      setMembership(mem);
    }).catch(() => router.replace("/clubs"))
      .finally(() => setLoading(false));
  }, [id, state.status, router]);

  async function toggleFollow() {
    if (!club) return;
    const prev = following;
    setFollowing(!prev);
    setFollowerCount((n) => n + (prev ? -1 : 1));
    setFollowLoading(true);
    try {
      if (prev) {
        await unfollowClub(club.id);
      } else {
        await followClub(club.id);
        toast(`Following ${club.name}`, "success");
      }
    } catch (err) {
      setFollowing(prev);
      setFollowerCount((n) => n + (prev ? 1 : -1));
      toast(extractErrorMessage(err), "error");
    } finally {
      setFollowLoading(false);
    }
  }

  async function toggleJoin() {
    if (!club) return;
    setJoinLoading(true);
    try {
      if (membership) {
        await leaveClub(club.id);
        setMembership(null);
        toast(`Left ${club.name}.`, "success");
      } else {
        await joinClub(club.id);
        setMembership({ role: "member" });
        toast(`Joined ${club.name}!`, "success");
      }
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setJoinLoading(false);
    }
  }

  if (loading) {
    return (
      <main className="flex-1">
        <div className="mx-auto max-w-2xl px-5 py-8 flex flex-col gap-4">
          <div className="rounded-2xl bg-surface-card h-40 animate-pulse" />
          <div className="rounded-2xl bg-surface-card h-24 animate-pulse" />
        </div>
      </main>
    );
  }

  if (!club) return null;

  const initials = club.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <main className="flex-1">
      {/* Club hero */}
      <div className="bg-navy px-5 pt-7 pb-6">
        <div className="mx-auto max-w-2xl">
          <Link href="/clubs" className="text-xs font-medium text-white/50 hover:text-white/80 transition">
            &larr; All clubs
          </Link>
          <div className="mt-5 flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center shrink-0 overflow-hidden">
              {club.logo_url ? (
                <img src={club.logo_url} alt={club.name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-2xl font-bold text-white/50">{initials}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-[22px] font-bold text-white leading-tight">{club.name}</h1>
              <p className="mt-0.5 text-sm text-white/50">{followerCount} follower{followerCount !== 1 ? "s" : ""}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={toggleJoin}
                disabled={joinLoading || (!!membership && (membership.role === "lead" || membership.role === "admin"))}
                className={`h-9 px-4 rounded-full text-sm font-semibold transition
                  ${membership
                    ? "bg-white/10 text-white hover:bg-white/20"
                    : "bg-white text-navy hover:opacity-90"
                  } disabled:opacity-50`}
              >
                {joinLoading ? "..." : membership ? `Member (${membership.role})` : "Join"}
              </button>
              <button
                onClick={toggleFollow}
                disabled={followLoading}
                className={`h-9 px-4 rounded-full text-sm font-semibold transition ${
                  following
                    ? "bg-white/10 text-white hover:bg-white/20"
                    : "bg-primary text-white hover:opacity-90"
                } disabled:opacity-50`}
              >
                {following ? "Following" : "Follow"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-6">
        {club.description && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">About</p>
            <p className="text-sm text-text-secondary leading-relaxed">{club.description}</p>
          </div>
        )}

        <section>
          <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Upcoming events</h2>
          {events.length === 0 ? (
            <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-6 text-center">
              <p className="text-sm text-text-secondary">No upcoming events from this club.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {events.map((event) => <EventCard key={event.id} event={event} />)}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
