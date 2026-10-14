"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { deleteTemplate, getLibrary, getLibraryTemplate, applyTemplate } from "@/lib/api/library";
import { getManagedEvents } from "@/lib/api/events";
import { getMyMemberships } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { Club, Event, LibraryTemplate, TemplateKind } from "@/lib/api/types";

const KINDS: Array<{ value: TemplateKind | ""; label: string }> = [
  { value: "", label: "Everything" },
  { value: "event_format", label: "Event formats" },
  { value: "form", label: "Registration forms" },
  { value: "paperwork_kit", label: "Paperwork kits" },
  { value: "certificate", label: "Certificate designs" },
];
const KIND_LABEL: Record<TemplateKind, string> = {
  event_format: "Event format",
  form: "Registration form",
  paperwork_kit: "Paperwork kit",
  certificate: "Certificate design",
};

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-2 text-sm outline-none focus:border-primary";

/**
 * What clubs have shared for each other to reuse: event formats,
 * registration forms, paperwork kits and certificate designs.
 */
export default function LibraryPage() {
  const { state } = useAuth();
  const router = useRouter();
  const [kind, setKind] = useState<TemplateKind | "">("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<LibraryTemplate[] | null>(null);
  const [coreClubs, setCoreClubs] = useState<Club[]>([]);
  const [events, setEvents] = useState<Event[]>([]);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getMyMemberships()
      .then((ms) => setCoreClubs(ms.filter((m) => m.role === "lead" || m.role === "core").map((m) => m.club)))
      .catch(() => {});
    getManagedEvents()
      .then((evs) => setEvents(evs.filter((e) => e.status !== "cancelled" && e.status !== "completed")))
      .catch(() => {});
  }, [state.status]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    let cancelled = false;
    const t = setTimeout(() => {
      getLibrary({ ...(kind ? { kind } : {}), ...(q.trim() ? { q: q.trim() } : {}) })
        .then((r) => !cancelled && setItems(r))
        .catch(() => !cancelled && setItems([]));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [state.status, kind, q]);

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl px-5 py-8 flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Template library</h1>
          <p className="mt-1 text-sm text-text-secondary">
            What clubs have shared for everyone to reuse. Share your own from an event&apos;s organiser console or your
            club&apos;s paperwork kits.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => setKind(k.value)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${kind === k.value ? "bg-navy text-white" : "bg-surface-card text-text-secondary hover:text-text-primary"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or club" className={`${field} h-10 w-full px-3`} aria-label="Search the library" />

        {items === null && <div className={`${card} h-32 animate-pulse`} />}
        {items?.length === 0 && (
          <div className={`${card} p-6 text-center`}>
            <p className="text-sm text-text-secondary">Nothing here yet. Be the first to share something.</p>
          </div>
        )}
        {items?.map((t) => (
          <TemplateCard
            key={t.id}
            template={t}
            coreClubs={coreClubs}
            events={events}
            onRemoved={() => setItems((prev) => prev?.filter((x) => x.id !== t.id) ?? null)}
          />
        ))}
      </div>
    </main>
  );
}

function TemplateCard({
  template: t,
  coreClubs,
  events,
  onRemoved,
}: {
  template: LibraryTemplate;
  coreClubs: Club[];
  events: Event[];
  onRemoved: () => void;
}) {
  const { toast } = useToast();
  const [detail, setDetail] = useState<LibraryTemplate | null>(null);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const coreIds = useMemo(() => new Set(coreClubs.map((c) => c.id)), [coreClubs]);
  const mine = !!t.club && coreIds.has(t.club.id);
  const needsEvent = t.kind === "form" || t.kind === "certificate";
  const needsClub = t.kind === "paperwork_kit";

  async function open() {
    if (detail) return setDetail(null);
    try {
      setDetail(await getLibraryTemplate(t.id));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  async function use() {
    if (!target) return;
    setBusy(true);
    try {
      if (needsEvent) {
        const ev = events.find((e) => e.id === target)!;
        const clubId = coreIds.has(ev.club_id) ? ev.club_id : coreClubs[0]?.id;
        await applyTemplate(t.id, { club_id: clubId, event_id: ev.id });
        toast(
          t.kind === "form" ? `Registration form set on "${ev.title}".` : `Certificate design set on "${ev.title}".`,
          "success",
        );
      } else {
        await applyTemplate(t.id, { club_id: target });
        toast("Kit copied to your club. Change it as you like.", "success");
      }
      setTarget("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function takeDown() {
    if (!confirm(`Remove "${t.name}" from the library? Clubs that already used it keep their copies.`)) return;
    try {
      await deleteTemplate(t.id);
      onRemoved();
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <article className={`${card} p-4 space-y-3`}>
      <div className="flex gap-4">
        {t.preview_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.preview_url} alt="" className="h-20 w-28 shrink-0 rounded-lg border border-divider object-cover" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-primary">{KIND_LABEL[t.kind]}</p>
          <h2 className="text-sm font-semibold text-text-primary">{t.name}</h2>
          <p className="text-xs text-text-secondary">
            {t.club?.name ?? "A club"} · {t.summary}
            {t.used_by_clubs > 0 && ` · used by ${t.used_by_clubs} club${t.used_by_clubs === 1 ? "" : "s"}`}
          </p>
          {t.description && <p className="mt-1 text-sm text-text-secondary">{t.description}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void open()} className="text-xs font-medium text-text-secondary hover:text-text-primary">
          {detail ? "Hide details" : "Details"}
        </button>
        {t.kind === "event_format" && coreClubs.length > 0 && (
          <Link href={`/manage/events/new?format=${t.id}`} className="ml-auto rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white">
            Start an event from this
          </Link>
        )}
        {(needsEvent ? events.length > 0 : needsClub ? coreClubs.length > 0 : false) && (
          <div className="ml-auto flex gap-2">
            <select value={target} onChange={(e) => setTarget(e.target.value)} className={field} aria-label={needsEvent ? "Event" : "Club"}>
              <option value="">{needsEvent ? "Use for an event…" : "Copy to a club…"}</option>
              {needsEvent
                ? events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)
                : coreClubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" disabled={!target || busy} onClick={() => void use()} className="rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-50">
              Use
            </button>
          </div>
        )}
        {mine && (
          <button type="button" onClick={() => void takeDown()} className="text-xs text-text-secondary hover:text-red-600">
            Take down
          </button>
        )}
      </div>

      {detail?.content && <TemplateDetail template={detail} />}
    </article>
  );
}

function TemplateDetail({ template: t }: { template: LibraryTemplate }) {
  const c = t.content!;
  if (t.kind === "form" || (t.kind === "event_format" && c.registration_form?.length)) {
    const qs = t.kind === "form" ? c.questions ?? [] : c.registration_form ?? [];
    return (
      <div className="rounded-xl bg-surface-base p-3 text-xs text-text-secondary space-y-1">
        {t.kind === "event_format" && <FormatFacts c={c} />}
        {qs.map((q) => (
          <p key={q.id}>
            <span className="text-text-primary">{q.label}</span>
            {q.required ? " *" : ""} · {q.type.replace("_", " ")}
            {q.options?.length ? `: ${q.options.join(", ")}` : ""}
          </p>
        ))}
      </div>
    );
  }
  if (t.kind === "event_format") {
    return (
      <div className="rounded-xl bg-surface-base p-3 text-xs text-text-secondary">
        <FormatFacts c={c} />
      </div>
    );
  }
  if (t.kind === "paperwork_kit") {
    return (
      <ul className="rounded-xl bg-surface-base p-3 text-xs text-text-secondary space-y-0.5">
        {(c.items ?? []).map((i, n) => (
          <li key={n}>
            <span className="text-text-primary">{i.title}</span> · {i.signer} · {i.lead_days} day{i.lead_days === 1 ? "" : "s"} before
            {!i.mandatory && " · optional"}
            {i.letter && " · letter"}
          </li>
        ))}
      </ul>
    );
  }
  return t.preview_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={t.preview_url} alt={`${t.name} preview`} className="w-full rounded-xl border border-divider" />
  ) : null;
}

function FormatFacts({ c }: { c: NonNullable<LibraryTemplate["content"]> }) {
  return (
    <p className="mb-1">
      {c.duration_minutes ? `${Math.round(c.duration_minutes / 6) / 10} hours` : ""}
      {c.capacity ? ` · ${c.capacity} seats` : " · no seat limit"}
      {Number(c.price) > 0 ? ` · ₹${Number(c.price)}` : " · free"}
      {c.is_online ? " · online" : ""}
      {c.allow_teams ? ` · teams of up to ${c.max_team_size}` : ""}
      {c.requires_approval ? " · organisers approve registrations" : ""}
      {c.description ? <span className="block mt-1">{c.description}</span> : null}
    </p>
  );
}
