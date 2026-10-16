"use client";

import { useEffect, useMemo, useState, type SubmitEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import {
  createRecruitmentPeriod,
  getApplications,
  getRecruitmentPeriods,
  reviewApplication,
  setRecruitmentStatus,
} from "@/lib/api/recruitment";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PrivateFileLink } from "@/components/private-file-link";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { Avatar } from "@/components/avatar";
import { FormBuilder } from "@/components/form-builder";
import { APPLICATION_LABELS } from "@/components/recruitment-card";
import type { Application, ApplicationStatus, FormQuestion, RecruitmentPeriod } from "@/lib/api/types";

const ROUND_LABELS: Record<RecruitmentPeriod["status"], string> = {
  OPEN: "Open",
  CLOSED: "Closed",
  RESULTS_ANNOUNCED: "Results out",
};

const FILTERS: Array<{ value: ApplicationStatus | "ALL"; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PENDING", label: "To review" },
  { value: "SHORTLISTED", label: "Shortlisted" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "REJECTED", label: "Not selected" },
];

const answerText = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(", ") : (v ?? ""));
const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** yyyy-mm-ddThh:mm in local time, for datetime-local inputs. */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ClubRecruitmentPage() {
  const { state } = useAuth();
  const router = useRouter();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [periods, setPeriods] = useState<RecruitmentPeriod[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getRecruitmentPeriods(clubId)
      .then((ps) => {
        setPeriods(ps);
        setSelected(ps[0]?.id ?? null);
        setCreating(ps.length === 0);
      })
      .catch((err) => toast(extractErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, [state.status, clubId, toast]);

  const period = periods.find((p) => p.id === selected) ?? null;

  async function changeRoundStatus(p: RecruitmentPeriod, status: RecruitmentPeriod["status"]) {
    if (status === "RESULTS_ANNOUNCED" && !confirm("Mark results as announced? The round can't be reopened after this.")) return;
    try {
      const updated = await setRecruitmentStatus(p.id, status);
      setPeriods((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: updated.status } : x)));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    }
  }

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl px-5 py-8 flex flex-col gap-6">
        <div>
          <Link href={`/clubs/${clubId}`} className="text-xs font-medium text-text-secondary hover:text-primary">
            &larr; Back to club
          </Link>
          <div className="mt-2 flex items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-text-primary">Recruitment</h1>
            {!creating && (
              <button type="button" onClick={() => setCreating(true)} className="h-9 px-4 rounded-full bg-primary text-white text-sm font-semibold hover:opacity-90">
                New round
              </button>
            )}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            Run an intake with your own questions. Accepting someone adds them to the club as a member.
          </p>
        </div>

        {loading && <div className="rounded-2xl bg-surface-card h-32 animate-pulse" />}

        {creating && (
          <NewRound
            clubId={clubId}
            onCancel={periods.length ? () => setCreating(false) : undefined}
            onCreated={(p) => {
              setPeriods((prev) => [p, ...prev]);
              setSelected(p.id);
              setCreating(false);
            }}
          />
        )}

        {periods.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {periods.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelected(p.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium border transition ${
                  p.id === selected ? "bg-navy text-white border-navy" : "border-divider text-text-primary hover:border-primary"
                }`}
              >
                {p.title} · {ROUND_LABELS[p.status]}
              </button>
            ))}
          </div>
        )}

        {period && (
          <>
            <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-text-secondary">
                {fmt(period.opens_at)} to {fmt(period.closes_at)}
                {period.max_applicants ? ` · up to ${period.max_applicants} applicants` : ""}
                {` · ${period.application_form.length} question${period.application_form.length === 1 ? "" : "s"}`}
              </div>
              <div className="flex gap-2">
                {period.status === "OPEN" && (
                  <SmallButton onClick={() => void changeRoundStatus(period, "CLOSED")}>Close applications</SmallButton>
                )}
                {period.status === "CLOSED" && (
                  <>
                    <SmallButton onClick={() => void changeRoundStatus(period, "OPEN")}>Reopen</SmallButton>
                    <SmallButton onClick={() => void changeRoundStatus(period, "RESULTS_ANNOUNCED")}>Results announced</SmallButton>
                  </>
                )}
              </div>
            </div>
            <Board key={period.id} period={period} />
          </>
        )}
      </div>
    </main>
  );
}

function SmallButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="rounded-lg border border-divider px-3 py-1.5 text-xs font-medium text-text-primary hover:border-primary transition">
      {children}
    </button>
  );
}

function NewRound({
  clubId,
  onCreated,
  onCancel,
}: {
  clubId: string;
  onCreated: (p: RecruitmentPeriod) => void;
  onCancel?: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [opensAt, setOpensAt] = useState(() => toLocalInput(new Date()));
  const [closesAt, setClosesAt] = useState(() => toLocalInput(new Date(Date.now() + 7 * 86400e3)));
  const [maxApplicants, setMaxApplicants] = useState("");
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [saving, setSaving] = useState(false);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (questions.some((q) => !q.label.trim())) {
      toast("Every question needs a label.", "error");
      return;
    }
    setSaving(true);
    try {
      const p = await createRecruitmentPeriod(clubId, {
        title: title.trim(),
        description: description.trim() || undefined,
        application_form: questions,
        opens_at: new Date(opensAt).toISOString(),
        closes_at: new Date(closesAt).toISOString(),
        max_applicants: maxApplicants ? Number(maxApplicants) : undefined,
      });
      toast("Recruitment round created.", "success");
      onCreated(p);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-5 flex flex-col gap-4">
      <h2 className="text-base font-semibold text-text-primary">New recruitment round</h2>
      <TextField label="Title *" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Fresher intake 2026" />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="round-description" className="text-sm font-medium text-text-primary">What you&apos;re looking for</label>
        <textarea
          id="round-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={5000}
          className="rounded-xl border border-divider bg-surface-card px-3 py-2.5 text-sm outline-none focus:border-primary"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Opens *" type="datetime-local" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
        <TextField label="Closes *" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
        <TextField label="Applicant limit" type="number" min={1} value={maxApplicants} onChange={(e) => setMaxApplicants(e.target.value)} placeholder="No limit" />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-text-primary">Application questions</p>
        <FormBuilder value={questions} onChange={setQuestions} />
      </div>
      <div className="flex gap-2 justify-end">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} className="w-auto! px-6">Cancel</Button>
        )}
        <Button type="submit" loading={saving} disabled={!title.trim()} className="w-auto! px-6">Open round</Button>
      </div>
    </form>
  );
}

function Board({ period }: { period: RecruitmentPeriod }) {
  const { toast } = useToast();
  const [apps, setApps] = useState<Application[]>([]);
  const [filter, setFilter] = useState<ApplicationStatus | "ALL">("ALL");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [acting, setActing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getApplications(period.id)
      .then((r) => setApps(r.data))
      .catch((err) => toast(extractErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, [period.id, toast]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: apps.length };
    for (const a of apps) c[a.status] = (c[a.status] ?? 0) + 1;
    return c;
  }, [apps]);

  const shown = filter === "ALL" ? apps : apps.filter((a) => a.status === filter);

  async function review(a: Application, status: ApplicationStatus) {
    if (status === "ACCEPTED" && !confirm(`Accept ${a.applicant?.name ?? "this applicant"}? They'll be added to the club.`)) return;
    setActing(a.id);
    try {
      const updated = await reviewApplication(a.id, status, notes[a.id]?.trim() || undefined);
      setApps((prev) => prev.map((x) => (x.id === a.id ? { ...x, status: updated.status, reviewer_note: updated.reviewer_note } : x)));
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setActing(null);
    }
  }

  async function copyEmails() {
    const emails = shown.map((a) => a.applicant?.email).filter(Boolean).join(", ");
    try {
      await navigator.clipboard.writeText(emails);
      toast(`Copied ${shown.length} email${shown.length === 1 ? "" : "s"}.`, "success");
    } catch {
      toast("Couldn't copy to the clipboard.", "error");
    }
  }

  if (loading) return <div className="rounded-2xl bg-surface-card h-32 animate-pulse" />;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              filter === f.value ? "bg-primary text-white" : "bg-surface-card text-text-secondary hover:text-text-primary"
            }`}
          >
            {f.label} ({counts[f.value] ?? 0})
          </button>
        ))}
        {shown.length > 0 && (
          <button type="button" onClick={() => void copyEmails()} className="ml-auto text-xs font-medium text-primary hover:opacity-80">
            Copy emails
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-6 text-center">
          <p className="text-sm text-text-secondary">{apps.length === 0 ? "No applications yet." : "Nothing here."}</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] divide-y divide-divider">
          {shown.map((a) => (
            <details key={a.id} className="group">
              <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none">
                <Avatar name={a.applicant?.name ?? "?"} src={a.applicant?.avatar_url ?? null} size={36} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-text-primary truncate">{a.applicant?.name ?? "Unknown"}</p>
                  <p className="text-xs text-text-secondary truncate">
                    {[a.applicant?.roll_number, a.applicant?.department].filter(Boolean).join(" · ") || a.applicant?.email}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-surface-base px-2.5 py-1 text-xs font-medium text-text-primary">
                  {APPLICATION_LABELS[a.status]}
                </span>
              </summary>
              <div className="px-4 pb-4 text-sm space-y-3">
                {a.applicant && (
                  <p className="text-text-secondary">
                    <Link href={`/people/${a.applicant.id}`} className="text-primary">Profile</Link>
                    {" · "}{a.applicant.email} · applied {fmt(a.created_at)}
                  </p>
                )}
                {period.application_form.map((q) => (
                  <div key={q.id}>
                    <p className="text-xs text-text-secondary">{q.label}</p>
                    {q.type === "file" && a.answers[q.id] ? (
                      <PrivateFileLink url={answerText(a.answers[q.id])}>Open file</PrivateFileLink>
                    ) : (
                      <p className="text-text-primary whitespace-pre-line">{answerText(a.answers[q.id]) || "—"}</p>
                    )}
                  </div>
                ))}
                <input
                  value={notes[a.id] ?? a.reviewer_note ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                  placeholder="Note to the applicant (optional)"
                  maxLength={1000}
                  className="h-9 w-full rounded-lg border border-divider bg-surface-card px-3 text-sm outline-none focus:border-primary"
                />
                <div className="flex flex-wrap gap-2">
                  {(["SHORTLISTED", "ACCEPTED", "REJECTED"] as const)
                    .filter((s) => s !== a.status)
                    .map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={acting === a.id}
                        onClick={() => void review(a, s)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                          s === "ACCEPTED"
                            ? "bg-primary text-white"
                            : s === "REJECTED"
                              ? "border border-divider text-red-600"
                              : "border border-divider text-text-primary"
                        }`}
                      >
                        {s === "SHORTLISTED" ? "Shortlist" : s === "ACCEPTED" ? "Accept" : "Decline"}
                      </button>
                    ))}
                </div>
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
