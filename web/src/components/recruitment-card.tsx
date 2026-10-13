"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { applyToRecruitment, getMyApplications, getRecruitmentPeriods } from "@/lib/api/recruitment";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { Button } from "@/components/button";
import { FormFields, firstMissing } from "@/components/form-fields";
import type { Application, FormAnswers, RecruitmentPeriod } from "@/lib/api/types";

export const APPLICATION_LABELS: Record<Application["status"], string> = {
  PENDING: "Under review",
  SHORTLISTED: "Shortlisted",
  ACCEPTED: "Accepted",
  REJECTED: "Not selected",
};

const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Open recruitment rounds on a club page, with the visitor's own application status. */
export function RecruitmentCard({ clubId }: { clubId: string }) {
  const [periods, setPeriods] = useState<RecruitmentPeriod[]>([]);
  const [mine, setMine] = useState<Record<string, Application>>({});
  const [applying, setApplying] = useState<RecruitmentPeriod | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);

  useEffect(() => {
    Promise.all([getRecruitmentPeriods(clubId), getMyApplications().catch(() => [])])
      .then(([ps, apps]) => {
        const now = Date.now();
        setLoadedAt(now);
        setPeriods(ps.filter((p) => p.status === "OPEN" && new Date(p.closes_at).getTime() > now));
        setMine(Object.fromEntries(apps.map((a) => [a.application_period_id, a])));
      })
      .catch(() => {});
  }, [clubId]);

  if (periods.length === 0) return null;

  return (
    <section>
      <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Recruiting</h2>
      <div className="flex flex-col gap-3">
        {periods.map((p) => {
          const app = mine[p.id];
          const notYet = new Date(p.opens_at).getTime() > loadedAt;
          return (
            <div key={p.id} className="rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-text-primary">{p.title}</h3>
                  <p className="text-xs text-text-secondary mt-0.5">
                    {notYet ? `Opens ${fmt(p.opens_at)}` : `Closes ${fmt(p.closes_at)}`}
                  </p>
                </div>
                {app ? (
                  <Link href="/recruitment" className="shrink-0 rounded-full bg-surface-base px-3 py-1 text-xs font-medium text-text-primary">
                    {APPLICATION_LABELS[app.status]}
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={notYet}
                    onClick={() => setApplying(p)}
                    className="shrink-0 h-8 px-4 rounded-full bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40"
                  >
                    Apply
                  </button>
                )}
              </div>
              {p.description && <p className="mt-2 text-sm text-text-secondary whitespace-pre-line">{p.description}</p>}
            </div>
          );
        })}
      </div>
      {applying && (
        <ApplyModal
          period={applying}
          onClose={() => setApplying(null)}
          onApplied={(a) => {
            setMine((m) => ({ ...m, [a.application_period_id]: a }));
            setApplying(null);
          }}
        />
      )}
    </section>
  );
}

function ApplyModal({
  period,
  onClose,
  onApplied,
}: {
  period: RecruitmentPeriod;
  onClose: () => void;
  onApplied: (a: Application) => void;
}) {
  const { toast } = useToast();
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [sending, setSending] = useState(false);
  const questions = period.application_form ?? [];

  async function submit() {
    const missing = firstMissing(questions, answers);
    if (missing) {
      toast(`"${missing.label}" is required.`, "error");
      return;
    }
    setSending(true);
    try {
      const app = await applyToRecruitment(period.id, answers);
      toast("Application sent.", "success");
      onApplied(app);
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-surface-card rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 pb-8">
        <h2 className="text-lg font-bold text-text-primary">{period.title}</h2>
        <p className="text-xs text-text-secondary mt-1">Closes {fmt(period.closes_at)}. You can apply once.</p>
        <div className="mt-5">
          {questions.length > 0 ? (
            <FormFields questions={questions} value={answers} onChange={setAnswers} />
          ) : (
            <p className="text-sm text-text-secondary">No questions for this round. Send your application to let the club know you&apos;re interested.</p>
          )}
        </div>
        <div className="mt-6 flex flex-col gap-2">
          <Button onClick={() => void submit()} loading={sending}>Send application</Button>
          <Button variant="text" onClick={onClose} className="self-center">Cancel</Button>
        </div>
      </div>
    </div>
  );
}
