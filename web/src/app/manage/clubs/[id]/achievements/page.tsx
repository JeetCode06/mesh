"use client";

import { useCallback, useEffect, useMemo, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { getClubMembers } from "@/lib/api/clubs";
import {
  addAchievement,
  creditAchievement,
  getClaimableAchievements,
  getClubAchievements,
  removeAchievement,
  updateAchievement,
  type Achievement,
  type AchievementInput,
} from "@/lib/api/showcase";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { AchievementList } from "@/components/achievement-list";
import type { ClubMember } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4";
const field = "h-10 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";
const today = () => new Date().toISOString().slice(0, 10);

/**
 * A club's achievements: add wins from anywhere by hand, put members' wins
 * at competitions on Mesh on the club's page, and edit or remove them.
 */
export default function ClubAchievementsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [list, setList] = useState<Achievement[] | null>(null);
  const [claimable, setClaimable] = useState<Achievement[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [editing, setEditing] = useState<Achievement | "new" | null>(null);

  const load = useCallback(
    () =>
      Promise.all([getClubAchievements(clubId), getClaimableAchievements(clubId)]).then(([mine, wins]) => {
        setList(mine);
        setClaimable(wins);
      }),
    [clubId],
  );

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    load().catch(() => router.replace(`/clubs/${clubId}`));
    getClubMembers(clubId).then((r) => setMembers(r.data)).catch(() => {});
  }, [state.status, clubId, router, load]);

  async function credit(a: Achievement) {
    try {
      await creditAchievement(a.id, clubId);
      toast("Added to your page.", "success");
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function remove(a: Achievement) {
    const q = a.from_competition
      ? `Take "${a.title}" off your page? It stays on the winners' profiles.`
      : `Delete "${a.title}"?`;
    if (!confirm(q)) return;
    try {
      await removeAchievement(a.id);
      await load();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (!list) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  return (
    <main className="flex-1 pb-12">
      <div className="bg-navy px-5 pt-7 pb-6">
        <div className="mx-auto max-w-2xl">
          <Link href={`/clubs/${clubId}`} className="text-xs text-white/50 hover:text-white/80">&larr; Club page</Link>
          <h1 className="mt-3 text-[22px] font-bold text-white">Achievements</h1>
          <p className="mt-1 text-sm text-white/60">What your club and its people have won. They show on your page, your college&apos;s page and the winners&apos; profiles.</p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl space-y-4 px-5 py-6">
        {claimable.length > 0 && (
          <section className={card}>
            <p className="mb-3 text-sm font-semibold text-text-primary">Wins by your members on Mesh</p>
            <AchievementList
              achievements={claimable}
              actions={(a) => (
                <button type="button" onClick={() => void credit(a)} className="text-xs font-semibold text-primary">
                  Add to our page
                </button>
              )}
            />
          </section>
        )}

        {editing ? (
          <AchievementForm
            key={editing === "new" ? "new" : editing.id}
            clubId={clubId}
            members={members}
            existing={editing === "new" ? null : editing}
            onDone={async () => {
              setEditing(null);
              await load();
            }}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <button type="button" onClick={() => setEditing("new")} className="w-full rounded-2xl border-2 border-dashed border-divider py-4 text-sm font-semibold text-primary transition hover:border-primary">
            + Add an achievement
          </button>
        )}

        <section className={card}>
          <p className="mb-3 text-sm font-semibold text-text-primary">On your page ({list.length})</p>
          <AchievementList
            achievements={list}
            empty="Nothing yet. Add a win from anywhere, or add your members' wins at competitions on Mesh."
            actions={(a) => (
              <>
                <button type="button" onClick={() => setEditing(a)} className="text-xs font-semibold text-primary">Edit</button>
                <button type="button" onClick={() => void remove(a)} className="text-xs font-semibold text-red-600">
                  {a.from_competition ? "Take off page" : "Delete"}
                </button>
              </>
            )}
          />
        </section>
      </div>
    </main>
  );
}

function AchievementForm({
  clubId,
  members,
  existing,
  onDone,
  onCancel,
}: {
  clubId: string;
  members: ClubMember[];
  existing: Achievement | null;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  // Wins from competitions on Mesh keep what the organisers published.
  const fixed = !!existing?.from_competition;
  const [form, setForm] = useState({
    title: existing?.title ?? "",
    event_name: existing?.event_name ?? "",
    awarded_on: existing?.awarded_on ?? today(),
    rank: existing?.rank ? String(existing.rank) : "",
    description: existing?.description ?? "",
    proof_url: existing?.proof_url ?? "",
  });
  const [people, setPeople] = useState<string[]>(existing?.people.map((p) => p.id) ?? []);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => m.user && (!q || m.user.name.toLowerCase().includes(q))).slice(0, 50);
  }, [members, search]);

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const proof = form.proof_url.trim();
    if (proof && !proof.startsWith("https://")) return toast("The proof link must start with https://", "error");
    setSaving(true);
    try {
      const input: AchievementInput = fixed
        ? { title: form.title, awarded_on: form.awarded_on, description: form.description.trim(), proof_url: proof || null }
        : {
            title: form.title.trim(),
            event_name: form.event_name.trim() || undefined,
            awarded_on: form.awarded_on,
            rank: form.rank ? Number(form.rank) : null,
            description: form.description.trim() || undefined,
            proof_url: proof || null,
            user_ids: people,
          };
      if (existing) {
        await updateAchievement(existing.id, fixed ? { description: input.description, proof_url: input.proof_url } : input);
      } else {
        await addAchievement(clubId, { ...input, rank: input.rank ?? undefined, proof_url: input.proof_url ?? undefined });
      }
      toast("Saved.", "success");
      await onDone();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={`${card} space-y-3`}>
      <p className="text-sm font-semibold text-text-primary">{existing ? "Edit achievement" : "Add an achievement"}</p>
      {fixed && <p className="text-xs text-text-secondary">This win was published by the organisers of {existing?.event?.title}. You can add a description and proof.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-text-secondary">
          Award *
          <input value={form.title} onChange={(e) => set("title", e.target.value)} required minLength={2} maxLength={100} disabled={fixed} placeholder="Winner, Best paper, Gold" className={`${field} mt-1`} />
        </label>
        <label className="block text-xs text-text-secondary">
          Where
          <input value={form.event_name} onChange={(e) => set("event_name", e.target.value)} maxLength={150} disabled={fixed} placeholder="Smart India Hackathon 2026" className={`${field} mt-1`} />
        </label>
        <label className="block text-xs text-text-secondary">
          When *
          <input type="date" value={form.awarded_on} onChange={(e) => set("awarded_on", e.target.value)} required disabled={fixed} className={`${field} mt-1`} />
        </label>
        <label className="block text-xs text-text-secondary">
          Place (optional)
          <input type="number" min={1} max={100} value={form.rank} onChange={(e) => set("rank", e.target.value)} disabled={fixed} placeholder="1" className={`${field} mt-1`} />
        </label>
      </div>
      <label className="block text-xs text-text-secondary">
        Description
        <textarea value={form.description} onChange={(e) => set("description", e.target.value)} rows={3} maxLength={2000} className={`${field} mt-1 h-auto py-2`} />
      </label>
      <label className="block text-xs text-text-secondary">
        Proof: a news story, certificate or results page
        <input value={form.proof_url} onChange={(e) => set("proof_url", e.target.value)} maxLength={500} placeholder="https://" className={`${field} mt-1`} />
      </label>
      {!fixed && (
        <div className="space-y-1.5">
          <p className="text-xs text-text-secondary">Who won it (club members{people.length ? `, ${people.length} chosen` : ""})</p>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search members" aria-label="Search members" className={field} />
          <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-lg border border-divider p-1.5">
            {shown.length === 0 && <p className="px-1 py-1 text-xs text-text-secondary">No members match.</p>}
            {shown.map((m) => (
              <label key={m.user!.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-primary/5">
                <input
                  type="checkbox"
                  checked={people.includes(m.user!.id)}
                  onChange={(e) => setPeople((p) => (e.target.checked ? [...p, m.user!.id] : p.filter((x) => x !== m.user!.id)))}
                />
                {m.user!.name}
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg border border-divider px-4 py-2 text-xs font-semibold text-text-primary">Cancel</button>
        <button type="submit" disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
