"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { addPaperwork, applyKit, getClubKits, getEventPaperwork } from "@/lib/api/paperwork";
import { getClubMembers } from "@/lib/api/clubs";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PaperworkItemRow } from "@/components/paperwork-item-row";
import type { ClubMember, Event, EventPaperwork, PaperworkKit } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary";

/** Recount the summary after a local change, so the bar moves straight away. */
function recount(p: EventPaperwork, now: number): EventPaperwork {
  const mandatory = p.items.filter((i) => i.mandatory);
  const signed = (i: { status: string }) => i.status === "signed";
  return {
    ...p,
    summary: {
      total: p.items.length,
      signed: p.items.filter(signed).length,
      mandatory_total: mandatory.length,
      mandatory_signed: mandatory.filter(signed).length,
      overdue: p.items.filter((i) => !signed(i) && i.due_at && new Date(i.due_at).getTime() < now).length,
    },
  };
}

/** Readiness at a glance: "Paperwork 4/6 signed". It never blocks publishing. */
export function PaperworkProgress({ summary }: { summary: EventPaperwork["summary"] }) {
  if (summary.total === 0) return null;
  const pct = Math.round((summary.signed / summary.total) * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <p className="font-semibold text-text-primary">
          Paperwork {summary.signed}/{summary.total} signed
        </p>
        <p className={`text-xs ${summary.overdue ? "text-red-600" : "text-text-secondary"}`}>
          {summary.overdue ? `${summary.overdue} overdue` : summary.mandatory_signed === summary.mandatory_total ? "All required signatures in" : `${summary.mandatory_total - summary.mandatory_signed} required still to go`}
        </p>
      </div>
      <div className="mt-2 h-2 rounded-full bg-navy/5 overflow-hidden">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** The signatures this event needs, who is chasing each, letters and scans. */
export function PaperworkTab({ event }: { event: Event }) {
  const { toast } = useToast();
  const [data, setData] = useState<EventPaperwork | null>(null);
  const [kits, setKits] = useState<PaperworkKit[]>([]);
  const [fields, setFields] = useState<string[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [now, setNow] = useState(0);
  const [kitId, setKitId] = useState("");
  const [title, setTitle] = useState("");
  const [signer, setSigner] = useState("");
  const [days, setDays] = useState("3");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getEventPaperwork(event.id)
      .then((p) => {
        setNow(Date.now());
        setData(p);
      })
      .catch((err) => toast(extractErrorMessage(err), "error"));
    getClubKits(event.club_id)
      .then((k) => {
        setKits([...k.college, ...k.club]);
        setFields(k.letter_fields);
      })
      .catch(() => {});
    getClubMembers(event.club_id).then((r) => setMembers(r.data)).catch(() => {});
  }, [event.id, event.club_id, toast]);

  async function addKit() {
    if (!kitId) return;
    setBusy(true);
    try {
      const before = data?.items.length ?? 0;
      const p = await applyKit(event.id, kitId);
      setData(p);
      const added = p.items.length - before;
      toast(added ? `Added ${added} item${added === 1 ? "" : "s"}.` : "This event already has everything in that kit.", "success");
      setKitId("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function add(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const item = await addPaperwork(event.id, { title: title.trim(), signer: signer.trim(), lead_days: Number(days) || 0 });
      setData((d) => d && recount({ ...d, items: [...d.items, item] }, now));
      setTitle("");
      setSigner("");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div className={`${card} h-24 animate-pulse`} />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Track the signatures this event needs. Print the filled-in letters, assign someone to chase each one and
        upload the signed copies. Mesh reminds whoever is chasing it as the due date comes up. Publishing never
        waits on this.
      </p>

      {data.items.length > 0 && (
        <div className={`${card} p-4`}>
          <PaperworkProgress summary={data.summary} />
        </div>
      )}

      {data.items.length > 0 && (
        <div className={`${card} divide-y divide-divider`}>
          {data.items.map((item) => (
            <PaperworkItemRow
              key={item.id}
              item={item}
              canManage={data.can_manage}
              members={members}
              letterFields={fields}
              now={now}
              onChange={(next) => setData((d) => d && recount({ ...d, items: d.items.map((i) => (i.id === next.id ? next : i)) }, now))}
              onDelete={(id) => setData((d) => d && recount({ ...d, items: d.items.filter((i) => i.id !== id) }, now))}
            />
          ))}
        </div>
      )}

      {data.can_manage && (
        <div className={`${card} p-4 space-y-3`}>
          <p className="text-sm font-semibold text-text-primary">
            {data.items.length ? "Add more" : "Start from a kit"}
          </p>
          <div className="flex flex-wrap gap-2">
            <select value={kitId} onChange={(e) => setKitId(e.target.value)} className={`${field} flex-1 min-w-48`} aria-label="Paperwork kit">
              <option value="">Choose a kit…</option>
              {kits.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name} ({k.items.length} item{k.items.length === 1 ? "" : "s"})
                </option>
              ))}
            </select>
            <button type="button" disabled={!kitId || busy} onClick={() => void addKit()} className="rounded-lg bg-primary px-4 text-xs font-semibold text-white disabled:opacity-50">
              Add kit
            </button>
          </div>
          <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_1fr_5rem_auto]">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Or one item: what needs signing" maxLength={120} className={field} />
            <input value={signer} onChange={(e) => setSigner(e.target.value)} placeholder="Signed by (e.g. HOD)" maxLength={80} className={field} />
            <input type="number" min={0} max={120} value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days before the event" title="Due this many days before the event" className={field} />
            <button type="submit" disabled={busy || !title.trim() || !signer.trim()} className="rounded-lg border border-divider px-4 text-xs font-semibold text-text-primary disabled:opacity-50">
              Add
            </button>
          </form>
          <p className="text-xs text-text-secondary">
            Kits are reusable lists. Make your club&apos;s own under{" "}
            <Link href={`/manage/clubs/${event.club_id}/paperwork`} className="text-primary">Paperwork kits</Link>.
          </p>
        </div>
      )}
    </div>
  );
}

/** The readiness bar on the console overview. */
export function PaperworkOverview({ eventId, onOpen }: { eventId: string; onOpen: () => void }) {
  const [summary, setSummary] = useState<EventPaperwork["summary"] | null>(null);

  useEffect(() => {
    getEventPaperwork(eventId).then((p) => setSummary(p.summary)).catch(() => {});
  }, [eventId]);

  if (!summary) return null;
  return (
    <button type="button" onClick={onOpen} className={`${card} block w-full p-4 text-left hover:opacity-90`}>
      {summary.total ? (
        <PaperworkProgress summary={summary} />
      ) : (
        <p className="text-sm text-text-secondary">
          <span className="font-semibold text-text-primary">Paperwork:</span> nothing tracked yet. Add the permissions and
          bookings this event needs &rarr;
        </p>
      )}
    </button>
  );
}
