"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { deleteKit, getClubKits, saveKit } from "@/lib/api/paperwork";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { KitItem, PaperworkKit } from "@/lib/api/types";
import { publishTemplate } from "@/lib/api/library";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

type Draft = { id?: string; name: string; description: string; items: KitItem[]; is_shared: boolean };

const blankItem = (): KitItem => ({ title: "", signer: "", mandatory: true, lead_days: 3 });

/** The club's reusable paperwork lists, next to the college's starter kits. */
export default function PaperworkKitsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [college, setCollege] = useState<PaperworkKit[]>([]);
  const [own, setOwn] = useState<PaperworkKit[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getClubKits(clubId)
      .then((k) => {
        setCollege(k.college);
        setOwn(k.club);
        setFields(k.letter_fields);
      })
      .catch((err) => toast(extractErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, [state.status, clubId, toast]);

  function edit(kit: PaperworkKit, copy = false) {
    setDraft({
      id: copy ? undefined : kit.id,
      name: copy ? `${kit.name} (our version)` : kit.name,
      description: kit.description ?? "",
      items: kit.items.map((i) => ({ ...i })),
      is_shared: copy ? false : (kit.is_shared ?? false),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setItem(i: number, patch: Partial<KitItem>) {
    setDraft((d) => d && { ...d, items: d.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const items = draft.items.map((i) => ({ ...i, letter: i.letter?.trim() ? i.letter : undefined }));
      const saved = await saveKit(clubId, { ...draft, items });
      setOwn((prev) => (draft.id ? prev.map((k) => (k.id === saved.id ? saved : k)) : [...prev, saved]));
      setDraft(null);
      toast("Kit saved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  async function share(kit: PaperworkKit) {
    if (!confirm(`Put a copy of "${kit.name}" in the template library for other clubs to reuse?`)) return;
    try {
      await publishTemplate(clubId, { kind: "paperwork_kit", name: kit.name, description: kit.description ?? undefined, kit_id: kit.id });
      toast("Shared to the template library.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function remove(kit: PaperworkKit) {
    if (!confirm(`Delete "${kit.name}"? Events that already used it keep their items.`)) return;
    try {
      await deleteKit(kit.id);
      setOwn((prev) => prev.filter((k) => k.id !== kit.id));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl px-5 py-8 flex flex-col gap-6">
        <div>
          <Link href={`/clubs/${clubId}`} className="text-xs font-medium text-text-secondary hover:text-primary">&larr; Back to club</Link>
          <div className="mt-2 flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-text-primary">Paperwork kits</h1>
            {!draft && (
              <button
                type="button"
                onClick={() => setDraft({ name: "", description: "", items: [blankItem()], is_shared: false })}
                className="h-9 px-4 rounded-full bg-primary text-white text-sm font-semibold hover:opacity-90"
              >
                New kit
              </button>
            )}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            A kit lists the signatures a kind of event needs. Add one to an event from its organiser console and every
            item gets a due date, someone to chase it and, if you write one, a letter ready to print. Kits other clubs
            have shared are in the <Link href="/library" className="text-primary">template library</Link>.
          </p>
        </div>

        {loading && <div className={`${card} h-32 animate-pulse`} />}

        {draft && (
          <div className={`${card} p-5 space-y-4`}>
            <div className="grid gap-2">
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Kit name, e.g. Workshop in a lab" maxLength={120} className={field} />
              <input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="When to use it (optional)" maxLength={500} className={field} />
            </div>

            {draft.items.map((it, i) => (
              <div key={i} className="rounded-xl border border-divider p-3 space-y-2">
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem]">
                  <input value={it.title} onChange={(e) => setItem(i, { title: e.target.value })} placeholder="What needs signing" maxLength={120} className={field} />
                  <input value={it.signer} onChange={(e) => setItem(i, { signer: e.target.value })} placeholder="Signed by" maxLength={80} className={field} />
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={it.lead_days}
                    onChange={(e) => setItem(i, { lead_days: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                    aria-label="Days before the event"
                    title="Due this many days before the event"
                    className={field}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-text-secondary">
                  <span>Due {it.lead_days} day{it.lead_days === 1 ? "" : "s"} before</span>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={it.mandatory} onChange={(e) => setItem(i, { mandatory: e.target.checked })} />
                    Required
                  </label>
                  <button type="button" onClick={() => setItem(i, { letter: it.letter === undefined ? "" : undefined })} className="text-primary">
                    {it.letter === undefined ? "Add a letter" : "Remove letter"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, items: draft.items.filter((_, j) => j !== i) })}
                    className="ml-auto hover:text-red-600"
                  >
                    Remove item
                  </button>
                </div>
                {it.letter !== undefined && (
                  <textarea
                    value={it.letter}
                    onChange={(e) => setItem(i, { letter: e.target.value })}
                    rows={8}
                    maxLength={10000}
                    placeholder={"To\nThe {{signer}},\n\nSubject: Permission for \"{{event.title}}\"\n\n…"}
                    className="w-full rounded-lg border border-divider bg-surface-card px-3 py-2 font-mono text-xs outline-none focus:border-primary"
                  />
                )}
              </div>
            ))}
            {fields.length > 0 && (
              <p className="text-xs text-text-secondary">
                Letters can use: {fields.map((f) => `{{${f}}}`).join(" ")}. List organisers with{" "}
                <code>{"{{#each organisers}}{{name}}{{/each}}"}</code>.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {draft.items.length < 30 && (
                <button type="button" onClick={() => setDraft({ ...draft, items: [...draft.items, blankItem()] })} className="text-sm font-medium text-primary">
                  + Add item
                </button>
              )}
              <div className="ml-auto flex gap-2">
                <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-divider px-4 py-2 text-xs font-semibold">Cancel</button>
                <button
                  type="button"
                  disabled={saving || !draft.name.trim() || draft.items.length === 0}
                  onClick={() => void save()}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Save kit
                </button>
              </div>
            </div>
          </div>
        )}

        {!loading && (
          <>
            <KitList
              title="Your club's kits"
              empty="None yet. Start a new one, or copy a college kit below and change it."
              kits={own}
              actions={(k) => (
                <>
                  <button type="button" onClick={() => edit(k)} className="text-xs font-medium text-primary">Edit</button>
                  <button type="button" onClick={() => void share(k)} className="text-xs font-medium text-primary">Share</button>
                  <button type="button" onClick={() => void remove(k)} className="text-xs text-text-secondary hover:text-red-600">Delete</button>
                </>
              )}
            />
            <KitList
              title="College starter kits"
              empty="This college hasn't set any up."
              kits={college}
              actions={(k) => (
                <button type="button" onClick={() => edit(k, true)} className="text-xs font-medium text-primary">Copy and edit</button>
              )}
            />
          </>
        )}
      </div>
    </main>
  );
}

function KitList({
  title,
  empty,
  kits,
  actions,
}: {
  title: string;
  empty: string;
  kits: PaperworkKit[];
  actions: (k: PaperworkKit) => React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">{title}</h2>
      {kits.length === 0 ? (
        <p className="text-sm text-text-secondary">{empty}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {kits.map((k) => (
            <div key={k.id} className={`${card} p-4`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-text-primary">
                    {k.name}
                  </p>
                  {k.description && <p className="text-xs text-text-secondary mt-0.5">{k.description}</p>}
                </div>
                <div className="flex shrink-0 gap-3">{actions(k)}</div>
              </div>
              <ul className="mt-2 space-y-0.5 text-xs text-text-secondary">
                {k.items.map((i, n) => (
                  <li key={n}>
                    {i.title} · {i.signer} · {i.lead_days} day{i.lead_days === 1 ? "" : "s"} before
                    {!i.mandatory && " · optional"}
                    {i.letter && " · letter"}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
