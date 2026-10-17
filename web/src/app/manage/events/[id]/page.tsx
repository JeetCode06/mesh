"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getEvent, getEventRegistrations, reviewRegistration, updateEvent } from "@/lib/api/events";
import { checkInRegistration, scanTicket } from "@/lib/api/scan";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PrivateFileLink } from "@/components/private-file-link";
import { QrScanner } from "@/components/qr-scanner";
import { PollsTab } from "@/components/console/polls-tab";
import { VolunteersTab } from "@/components/console/volunteers-tab";
import { FeedbackTab } from "@/components/console/feedback-tab";
import { WaitlistList } from "@/components/console/waitlist-list";
import { PaperworkOverview, PaperworkTab } from "@/components/console/paperwork-tab";
import { BudgetTab } from "@/components/console/budget-tab";
import { CompetitionTab } from "@/components/console/competition-tab";
import { TournamentTab } from "@/components/console/tournament-tab";
import type { Event, FormQuestion, OrganiserRegistration, RegistrationStatus } from "@/lib/api/types";
import { CohostsCard } from "@/components/cohosts";
import { ShareCard } from "@/components/console/share-card";

type Tab = "overview" | "registrants" | "check-in" | "competition" | "tournament" | "paperwork" | "budget" | "volunteers" | "polls" | "feedback";
const TABS: Tab[] = ["overview", "registrants", "check-in", "competition", "tournament", "paperwork", "budget", "volunteers", "polls", "feedback"];

const STATUS: Partial<Record<RegistrationStatus, { label: string; className: string }>> = {
  AWAITING_APPROVAL: { label: "Awaiting approval", className: "bg-amber-100 text-amber-700" },
  CONFIRMED: { label: "Confirmed", className: "bg-emerald-100 text-emerald-700" },
  ATTENDED: { label: "Checked in", className: "bg-navy/10 text-navy" },
  PENDING: { label: "Payment due", className: "bg-amber-100 text-amber-700" },
  PENDING_PAYMENT: { label: "Payment due", className: "bg-amber-100 text-amber-700" },
  REJECTED: { label: "Not approved", className: "bg-red-100 text-red-700" },
  CANCELLED: { label: "Cancelled", className: "bg-red-100 text-red-700" },
  NO_SHOW: { label: "No show", className: "bg-navy/5 text-text-secondary" },
};

const answerText = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(", ") : (v ?? ""));

/** RFC 4180 CSV, with formula-looking cells defused for spreadsheets. */
function toCsv(rows: string[][]): string {
  const cell = (v: string) => {
    const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

export default function OrganiserConsolePage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();

  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => {
    const asked = searchParams.get("tab") as Tab | null;
    return asked && TABS.includes(asked) ? asked : "overview";
  });
  const [event, setEvent] = useState<Event | null>(null);
  const [form, setForm] = useState<FormQuestion[]>([]);
  const [registrations, setRegistrations] = useState<OrganiserRegistration[]>([]);
  const [filter, setFilter] = useState("");
  const [acting, setActing] = useState<string | null>(null);
  const [lastScan, setLastScan] = useState<{ ok: boolean; text: string } | null>(null);
  const [manualCode, setManualCode] = useState("");

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    Promise.all([getEvent(id), getEventRegistrations(id)])
      .then(([ev, regs]) => {
        setEvent(ev);
        setForm(regs.form);
        setRegistrations(regs.registrations);
      })
      .catch((err) => {
        toast(extractErrorMessage(err), "error");
        router.replace(`/events/${id}`);
      });
  }, [state.status, id, router, toast]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of registrations) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [registrations]);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return registrations;
    return registrations.filter((r) =>
      [r.user?.name, r.user?.email, r.user?.roll_number].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [registrations, filter]);

  function patch(id_: string, changes: Partial<OrganiserRegistration>) {
    setRegistrations((prev) => prev.map((r) => (r.id === id_ ? { ...r, ...changes } : r)));
  }

  async function review(r: OrganiserRegistration, approve: boolean) {
    setActing(r.id);
    try {
      const updated = await reviewRegistration(id, r.id, approve);
      patch(r.id, { status: updated.status });
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  async function checkIn(r: OrganiserRegistration) {
    setActing(r.id);
    try {
      const result = await checkInRegistration(r.id);
      patch(r.id, { status: "ATTENDED", checked_in_at: result.attendee.checked_in_at });
      toast(`${result.attendee.name} checked in.`, "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  const onScan = useCallback(
    async (code: string) => {
      try {
        const result = await scanTicket(code.trim());
        setLastScan({ ok: true, text: `${result.attendee.name} checked in` });
        setRegistrations((prev) =>
          prev.map((r) => (r.user?.email === result.attendee.email ? { ...r, status: "ATTENDED", checked_in_at: result.attendee.checked_in_at } : r)),
        );
      } catch (err) {
        setLastScan({ ok: false, text: extractErrorMessage(err) });
      }
    },
    [],
  );

  function exportCsv() {
    if (!event) return;
    const header = ["Name", "Email", "Roll number", "Department", "Status", "Registered", "Checked in", ...form.map((q) => q.label)];
    const rows = registrations.map((r) => [
      r.user?.name ?? "",
      r.user?.email ?? "",
      r.user?.roll_number ?? "",
      r.user?.department ?? "",
      STATUS[r.status]?.label ?? r.status,
      new Date(r.registered_at).toLocaleString("en-IN"),
      r.checked_in_at ? new Date(r.checked_in_at).toLocaleString("en-IN") : "",
      ...form.map((q) => answerText(r.answers[q.id])),
    ]);
    const blob = new Blob([toCsv([header, ...rows])], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${event.title.replace(/[^a-z0-9]+/gi, "_")}_registrants.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyEmails() {
    const emails = registrations
      .filter((r) => r.status === "CONFIRMED" || r.status === "ATTENDED")
      .map((r) => r.user?.email)
      .filter(Boolean)
      .join(", ");
    await navigator.clipboard.writeText(emails);
    toast("Emails of confirmed people copied.", "success");
  }

  async function setStatus(status: "cancelled" | "completed") {
    if (!event) return;
    const verb = status === "cancelled" ? "Cancel" : "Mark as completed";
    if (!confirm(`${verb} "${event.title}"? This cannot be undone.`)) return;
    try {
      const updated = await updateEvent(event.id, { status });
      setEvent({ ...event, status: updated.status });
      toast(status === "cancelled" ? "Event cancelled." : "Event completed.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  if (!event) {
    return (
      <main className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </main>
    );
  }

  const confirmed = (counts.CONFIRMED ?? 0) + (counts.ATTENDED ?? 0);
  const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

  const modules = event.club?.settings?.modules ?? {};
  const tabs: Tab[] = [
    "overview",
    "registrants",
    "check-in",
    "competition",
    "tournament",
    ...((modules.paperwork ?? true) ? (["paperwork"] as Tab[]) : []),
    ...((modules.funds ?? false) ? (["budget"] as Tab[]) : []),
    ...((modules.volunteers ?? true) ? (["volunteers"] as Tab[]) : []),
    ...((modules.polls ?? true) ? (["polls"] as Tab[]) : []),
    "feedback",
  ];

  return (
    <main className="flex-1">
      <div className="bg-navy px-5 pt-7 pb-0">
        <div className="mx-auto max-w-3xl">
          <Link href={`/events/${event.id}`} className="text-xs text-white/50 hover:text-white/80">&larr; Event page</Link>
          <h1 className="mt-3 text-[22px] font-bold text-white">{event.title}</h1>
          <p className="mt-1 text-sm text-white/50 capitalize">{event.status}</p>
          <nav className="mt-5 flex gap-6 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`shrink-0 pb-3 text-sm font-medium capitalize border-b-2 transition ${tab === t ? "border-primary text-white" : "border-transparent text-white/60 hover:text-white"}`}
              >
                {t.replace("-", " ")}
                {t === "registrants" && counts.AWAITING_APPROVAL ? ` (${counts.AWAITING_APPROVAL})` : ""}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-5 py-6 space-y-4">
        {tab === "overview" && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ["Confirmed", confirmed],
                ["Checked in", counts.ATTENDED ?? 0],
                ["Awaiting approval", counts.AWAITING_APPROVAL ?? 0],
                ["Seats", event.capacity ? `${event.registered_count}/${event.capacity}` : "No limit"],
              ].map(([label, value]) => (
                <div key={label as string} className={`${card} p-4`}>
                  <p className="text-xs text-text-secondary">{label}</p>
                  <p className="mt-1 text-2xl font-bold text-text-primary">{value}</p>
                </div>
              ))}
            </div>
            {(modules.paperwork ?? true) && <PaperworkOverview eventId={event.id} onOpen={() => setTab("paperwork")} />}
            <AnswerSummary form={form} registrations={registrations} />
            <CohostsCard eventId={event.id} hostClubId={event.club_id} />
            <ShareCard event={event} questions={form} />
            <div className={`${card} p-4 flex flex-wrap gap-2`}>
              <Link href={`/manage/events/${event.id}/edit`} className="rounded-full border border-divider px-4 py-2 text-sm font-semibold">Edit event</Link>
              <Link href={`/manage/events/${event.id}/certificates`} className="rounded-full border border-divider px-4 py-2 text-sm font-semibold">Certificates</Link>
              {event.status === "published" && (
                <>
                  <button type="button" onClick={() => void setStatus("completed")} className="rounded-full border border-divider px-4 py-2 text-sm font-semibold">Mark completed</button>
                  <button type="button" onClick={() => void setStatus("cancelled")} className="rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-600">Cancel event</button>
                </>
              )}
            </div>
          </>
        )}

        {tab === "registrants" && (
          <>
            <div className="flex flex-wrap gap-2">
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search name, email, roll number"
                className="h-10 flex-1 min-w-[200px] rounded-xl border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
              />
              <button type="button" onClick={exportCsv} className="h-10 rounded-xl border border-divider px-4 text-sm font-semibold">Export CSV</button>
              <button type="button" onClick={() => void copyEmails()} className="h-10 rounded-xl border border-divider px-4 text-sm font-semibold">Copy emails</button>
            </div>
            {visible.length === 0 ? (
              <p className="text-sm text-text-secondary py-8 text-center">No registrations yet.</p>
            ) : (
              <div className={`${card} divide-y divide-divider overflow-hidden`}>
                {visible.map((r) => (
                  <details key={r.id} className="group">
                    <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-text-primary truncate">{r.user?.name ?? "Unknown"}</p>
                        <p className="text-xs text-text-secondary truncate">{r.user?.roll_number ?? r.user?.email}</p>
                      </div>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${STATUS[r.status]?.className ?? "bg-navy/5"}`}>
                        {STATUS[r.status]?.label ?? r.status}
                      </span>
                      {r.status === "AWAITING_APPROVAL" && (
                        <span className="flex gap-1.5" onClick={(e) => e.preventDefault()}>
                          <button type="button" disabled={acting === r.id} onClick={() => void review(r, false)} className="rounded-lg border border-red-200 px-2.5 py-1 text-xs text-red-600 disabled:opacity-50">Decline</button>
                          <button type="button" disabled={acting === r.id} onClick={() => void review(r, true)} className="rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50">Approve</button>
                        </span>
                      )}
                      {r.status === "CONFIRMED" && (
                        <button
                          type="button"
                          disabled={acting === r.id}
                          onClick={(e) => { e.preventDefault(); void checkIn(r); }}
                          className="rounded-lg border border-divider px-2.5 py-1 text-xs disabled:opacity-50"
                        >
                          Check in
                        </button>
                      )}
                    </summary>
                    <div className="px-4 pb-4 text-sm space-y-2">
                      {r.user?.email && <p className="text-text-secondary">{r.user.email}</p>}
                      {form.length === 0 && <p className="text-text-secondary">No registration questions.</p>}
                      {form.map((q) => (
                        <div key={q.id}>
                          <p className="text-xs text-text-secondary">{q.label}</p>
                          {q.type === "file" && r.answers[q.id] ? (
                            <PrivateFileLink url={answerText(r.answers[q.id])}>Open file</PrivateFileLink>
                          ) : (
                            <p className="text-text-primary whitespace-pre-line">{answerText(r.answers[q.id]) || "—"}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            )}
            {(event.capacity ?? 0) > 0 && <WaitlistList eventId={event.id} />}
          </>
        )}

        {tab === "competition" && <CompetitionTab event={event} />}
        {tab === "tournament" && <TournamentTab event={event} />}
        {tab === "paperwork" && <PaperworkTab event={event} />}
        {tab === "budget" && <BudgetTab event={event} />}
        {tab === "volunteers" && <VolunteersTab event={event} />}
        {tab === "polls" && <PollsTab eventId={event.id} />}
        {tab === "feedback" && <FeedbackTab eventId={event.id} />}

        {tab === "check-in" && (
          <div className="max-w-sm mx-auto space-y-3">
            <QrScanner onCode={onScan} />
            {lastScan && (
              <p className={`rounded-xl px-4 py-3 text-sm font-medium ${lastScan.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                {lastScan.text}
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (manualCode.trim()) void onScan(manualCode).then(() => setManualCode(""));
              }}
              className="flex gap-2"
            >
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Or type the ticket code"
                className="h-10 flex-1 rounded-xl border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
              />
              <button type="submit" className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white">Check in</button>
            </form>
            <p className="text-xs text-text-secondary text-center">
              {counts.ATTENDED ?? 0} of {confirmed} checked in. People without their QR can be checked in from Registrants.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

/** Counts per choice for each choice question. */
function AnswerSummary({ form, registrations }: { form: FormQuestion[]; registrations: OrganiserRegistration[] }) {
  const choiceQuestions = form.filter((q) => q.type === "single_choice" || q.type === "multiple_choice");
  if (choiceQuestions.length === 0) return null;
  const counted = registrations.filter((r) => r.status !== "CANCELLED" && r.status !== "REJECTED");

  return (
    <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 space-y-4">
      <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Answers</p>
      {choiceQuestions.map((q) => {
        const tally = new Map<string, number>((q.options ?? []).map((o) => [o, 0]));
        for (const r of counted) {
          const v = r.answers[q.id];
          for (const o of Array.isArray(v) ? v : v ? [v] : []) tally.set(o, (tally.get(o) ?? 0) + 1);
        }
        const max = Math.max(1, ...tally.values());
        return (
          <div key={q.id}>
            <p className="text-sm font-medium text-text-primary mb-1.5">{q.label}</p>
            {[...tally.entries()].map(([option, n]) => (
              <div key={option} className="flex items-center gap-2 text-xs mb-1">
                <span className="w-32 truncate text-text-secondary">{option}</span>
                <span className="flex-1 h-2 rounded-full bg-navy/5 overflow-hidden">
                  <span className="block h-full bg-primary rounded-full" style={{ width: `${(n / max) * 100}%` }} />
                </span>
                <span className="w-6 text-right text-text-primary">{n}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
