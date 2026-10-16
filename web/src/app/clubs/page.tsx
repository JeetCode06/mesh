"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getClubs, followClub, unfollowClub, isFollowingClub } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { Club } from "@/lib/api/types";
import { CollegeScopeSwitch } from "@/components/college-scope-switch";
import { useCollegeScope } from "@/lib/college-scope";

const AVATAR_COLORS = [
  "bg-violet-100 text-violet-700",
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-700",
  "bg-rose-100 text-rose-700",
  "bg-indigo-100 text-indigo-700",
  "bg-teal-100 text-teal-700",
];

function clubColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) & 0xffff;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function ClubInitials({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  if (logoUrl) {
    return <img src={logoUrl} alt={name} className="w-full h-full object-cover" />;
  }
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span className={`w-full h-full flex items-center justify-center text-sm font-bold rounded-xl ${clubColor(name)}`}>
      {initials}
    </span>
  );
}

function ClubCard({ club, showCollege }: { club: Club; showCollege: boolean }) {
  const { toast } = useToast();
  const [following, setFollowing] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    isFollowingClub(club.id)
      .then(setFollowing)
      .catch(() => setFollowing(false));
  }, [club.id]);

  async function toggleFollow() {
    if (following === null) return;
    const prev = following;
    setFollowing(!prev);
    setLoading(true);
    try {
      if (prev) {
        await unfollowClub(club.id);
      } else {
        await followClub(club.id);
        toast(`Following ${club.name}`, "success");
      }
    } catch (err) {
      setFollowing(prev);
      toast(extractErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 flex items-center gap-4">
      <Link href={`/clubs/${club.id}`} className="flex-1 flex items-center gap-4 min-w-0">
        <div className="w-12 h-12 rounded-xl shrink-0 overflow-hidden">
          <ClubInitials name={club.name} logoUrl={club.logo_url} />
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-text-primary truncate">
            {club.name}
            {showCollege && club.college && (
              <span className="ml-1.5 text-xs font-medium text-text-secondary">{club.college.short_name}</span>
            )}
          </p>
          {club.description && (
            <p className="mt-0.5 text-xs text-text-secondary line-clamp-1">{club.description}</p>
          )}
        </div>
      </Link>
      <button
        onClick={toggleFollow}
        disabled={loading || following === null}
        className={`shrink-0 h-8 px-3.5 rounded-full text-xs font-semibold transition ${
          following
            ? "bg-navy/5 text-text-secondary hover:bg-red-50 hover:text-red-600"
            : "bg-primary text-white hover:opacity-90"
        } disabled:opacity-40`}
      >
        {following === null ? "..." : following ? "Following" : "Follow"}
      </button>
    </div>
  );
}

export default function ClubsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const scope = useCollegeScope();

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated" || !scope.ready) return;
    getClubs(1, 100, scope.slug)
      .then((res) => setClubs(res.data))
      .catch(() => setClubs([]))
      .finally(() => setLoading(false));
  }, [state.status, scope.ready, scope.slug]);

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-5">
        <div className="mx-auto max-w-2xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-[26px] font-bold text-white leading-tight tracking-tight">Clubs</h1>
              <p className="mt-1 text-sm text-white/50">
                {scope.all ? "Clubs across colleges" : `Find and follow clubs at ${scope.mine?.short_name}`}
              </p>
              {scope.mine && (
                <div className="mt-3">
                  <CollegeScopeSwitch
                    mineLabel={scope.mine.short_name}
                    all={scope.all}
                    onChange={(all) => {
                      setLoading(true);
                      scope.choose(all);
                    }}
                  />
                </div>
              )}
            </div>
            <Link
              href="/clubs/new"
              className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 transition"
            >
              Start a club
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6">
        {loading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="rounded-2xl bg-surface-card h-20 animate-pulse" />
            ))}
          </div>
        ) : clubs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-lg font-semibold text-text-primary">No clubs yet</p>
            <p className="mt-1 text-sm text-text-secondary">Be the first: start a club and invite your members.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {clubs.map((club) => <ClubCard key={club.id} club={club} showCollege={scope.all} />)}
          </div>
        )}
      </div>
    </main>
  );
}
