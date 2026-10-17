"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import {
  getClub,
  isFollowingClub,
  followClub,
  unfollowClub,
  getFollowerCount,
  getClubEvents,
  getClubMembers,
  joinClub,
  leaveClub,
  getMyMembership,
} from "@/lib/api/clubs";
import { getAnnouncements, postAnnouncement, deleteAnnouncement } from "@/lib/api/announcements";
import { extractErrorMessage } from "@/lib/api/client";
import { amOperator, setClubVerified } from "@/lib/api/operators";
import { useToast } from "@/components/toast";
import { EventCard } from "@/components/event-card";
import { Avatar, VerifiedBadge } from "@/components/avatar";
import { Button } from "@/components/button";
import { RecruitmentCard } from "@/components/recruitment-card";
import { ClaimsPanel } from "@/components/funds/claims-panel";
import type { Announcement, ClubDetail, ClubMember, Event } from "@/lib/api/types";

const ROLE_LABELS: Record<string, string> = {
  lead: "Lead",
  core: "Core team",
  volunteer: "Volunteer",
  member: "Member",
};

const ROLE_ORDER = ["lead", "core", "volunteer", "member"];

export default function ClubDetailPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [club, setClub] = useState<ClubDetail | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [following, setFollowing] = useState<boolean>(false);
  const [followerCount, setFollowerCount] = useState<number>(0);
  const [membership, setMembership] = useState<{ role: string; can_manage_funds?: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [followLoading, setFollowLoading] = useState(false);
  const [joinLoading, setJoinLoading] = useState(false);
  const [isOperator, setIsOperator] = useState(false);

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
      amOperator().catch(() => false),
    ]).then(([c, f, count, evs, mem, op]) => {
      setIsOperator(op);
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

  async function toggleVerified() {
    if (!club) return;
    try {
      const updated = await setClubVerified(club.id, !club.is_verified);
      setClub({ ...club, is_verified: updated.is_verified });
      toast(updated.is_verified ? "Club verified." : "Verification removed.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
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
  const isLead = membership?.role === "lead";
  const canPost = isLead || membership?.role === "core";
  const settings = club.settings ?? {};
  const recruitmentOn = settings.modules?.recruitment ?? true;
  const fundsOn = settings.modules?.funds ?? false;

  return (
    <main className="flex-1">
      {/* Club hero */}
      <div
        className="bg-navy px-5 pt-7 pb-6 bg-cover bg-center"
        style={settings.banner_url ? { backgroundImage: `linear-gradient(rgba(11,28,48,.75), rgba(11,28,48,.9)), url(${settings.banner_url})` } : undefined}
      >
        <div className="mx-auto max-w-2xl">
          <Link href="/clubs" className="text-xs font-medium text-white/50 hover:text-white/80 transition">
            &larr; All clubs
          </Link>
          <div className="mt-5 flex items-center gap-4">
            <div
              className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center shrink-0 overflow-hidden"
              style={settings.color ? { boxShadow: `0 0 0 3px ${settings.color}` } : undefined}
            >
              {club.logo_url ? (
                <img src={club.logo_url} alt={club.name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-2xl font-bold text-white/50">{initials}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[22px] font-bold text-white leading-tight">{club.name}</h1>
                {club.is_verified && <VerifiedBadge />}
              </div>
              {club.college && (
                <Link href={`/c/${club.college.slug}`} className="mt-0.5 inline-block text-xs font-medium text-white/60 hover:text-white">
                  {club.college.name ?? club.college.short_name}
                </Link>
              )}
              {settings.tagline && <p className="mt-0.5 text-sm text-white/70">{settings.tagline}</p>}
              <p className="mt-0.5 text-sm text-white/50">{followerCount} follower{followerCount !== 1 ? "s" : ""}</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleJoin}
              disabled={joinLoading || isLead}
              title={isLead ? "Leads step down from the members page before leaving" : undefined}
              className={`h-9 px-4 rounded-full text-sm font-semibold transition
                ${membership
                  ? "bg-white/10 text-white hover:bg-white/20"
                  : "bg-white text-navy hover:opacity-90"
                } disabled:opacity-50`}
            >
              {joinLoading ? "..." : membership ? `${ROLE_LABELS[membership.role] ?? membership.role} · Leave` : "Join"}
            </button>
            <button
              type="button"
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
            {isOperator && (
              <button
                type="button"
                onClick={() => void toggleVerified()}
                className="h-9 px-4 rounded-full text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition"
              >
                {club.is_verified ? "Remove verification" : "Verify club"}
              </button>
            )}
            {fundsOn && membership?.can_manage_funds && (
              <Link href={`/manage/clubs/${club.id}/funds`} className="h-9 px-4 rounded-full text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition inline-flex items-center">
                Funds
              </Link>
            )}
            {canPost && (settings.modules?.paperwork ?? true) && (
              <Link href={`/manage/clubs/${club.id}/paperwork`} className="h-9 px-4 rounded-full text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition inline-flex items-center">
                Paperwork kits
              </Link>
            )}
            {canPost && (
              <Link href={`/manage/fests/new?club=${club.id}`} className="h-9 px-4 rounded-full text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition inline-flex items-center">
                Start a fest
              </Link>
            )}
            {canPost && recruitmentOn && (
              <Link href={`/manage/clubs/${club.id}/recruitment`} className="h-9 px-4 rounded-full text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition inline-flex items-center">
                Recruitment
              </Link>
            )}
            {isLead && (
              <>
                <Link href={`/manage/clubs/${club.id}/members`} className="h-9 px-4 rounded-full text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition inline-flex items-center">
                  Members
                </Link>
                <Link href={`/manage/clubs/${club.id}/settings`} className="h-9 px-4 rounded-full text-sm font-semibold bg-white/10 text-white hover:bg-white/20 transition inline-flex items-center">
                  Settings
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-5 py-6 space-y-6">
        {(club.description || settings.links?.length) && (
          <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">About</p>
            {club.description && <p className="text-sm text-text-secondary leading-relaxed">{club.description}</p>}
            {settings.links && settings.links.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {settings.links.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border border-divider px-3 py-1 text-xs font-medium text-primary hover:border-primary transition"
                  >
                    {l.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {recruitmentOn && !canPost && <RecruitmentCard clubId={club.id} />}

        <ClubFeed clubId={club.id} canPost={canPost} isLead={isLead} />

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

        {fundsOn && membership && !membership.can_manage_funds && (
          <section>
            <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Expenses</h2>
            <ClaimsPanel clubId={club.id} events={events.map((e) => ({ id: e.id, title: e.title }))} compact />
          </section>
        )}

        {membership && <ClubRoster clubId={club.id} />}
      </div>
    </main>
  );
}

function ClubFeed({ clubId, canPost, isLead }: { clubId: string; canPost: boolean; isLead: boolean }) {
  const { state } = useAuth();
  const { toast } = useToast();
  const [posts, setPosts] = useState<Announcement[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    getAnnouncements(clubId).then((r) => setPosts(r.data)).catch(() => {});
  }, [clubId]);

  async function handlePost(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setPosting(true);
    try {
      const created = await postAnnouncement({ club_id: clubId, title: title.trim(), body: body.trim() || undefined });
      setPosts((prev) => [created, ...prev]);
      setTitle("");
      setBody("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setPosting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this announcement?")) return;
    try {
      await deleteAnnouncement(id);
      setPosts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (!canPost && posts.length === 0) return null;
  const me = state.status === "authenticated" ? state.user.id : null;

  return (
    <section>
      <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Announcements</h2>
      <div className="flex flex-col gap-3">
        {canPost && (
          <form onSubmit={handlePost} className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 flex flex-col gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Headline"
              maxLength={200}
              className="h-10 rounded-xl border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
            />
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Details (optional)"
              rows={2}
              maxLength={10000}
              className="rounded-xl border border-divider bg-surface-card px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <Button type="submit" loading={posting} disabled={title.trim().length === 0} className="self-end">
              Post
            </Button>
          </form>
        )}
        {posts.map((p) => (
          <article key={p.id} className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm font-semibold text-text-primary">{p.title}</h3>
              {(isLead || p.posted_by === me) && (
                <button type="button" onClick={() => handleDelete(p.id)} className="text-xs text-text-secondary hover:text-red-600 transition">
                  Delete
                </button>
              )}
            </div>
            {p.body && <p className="mt-1 text-sm text-text-secondary whitespace-pre-line">{p.body}</p>}
            <p className="mt-2 text-xs text-text-secondary">
              {p.author?.name ? `${p.author.name} · ` : ""}
              {new Date(p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ClubRoster({ clubId }: { clubId: string }) {
  const [members, setMembers] = useState<ClubMember[]>([]);

  useEffect(() => {
    getClubMembers(clubId).then((r) => setMembers(r.data)).catch(() => {});
  }, [clubId]);

  if (members.length === 0) return null;
  const sorted = [...members].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));

  return (
    <section>
      <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">
        Members ({members.length})
      </h2>
      <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider">
        {sorted.map((m) => m.user && (
          <Link key={m.id} href={`/people/${m.user.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-base transition">
            <Avatar name={m.user.name} src={m.user.avatar_url} size={36} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-text-primary truncate">{m.user.name}</p>
              <p className="text-xs text-text-secondary">
                {m.position ? `${m.position} · ` : ""}{ROLE_LABELS[m.role] ?? m.role}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
