"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-context";
import { getFundsSummary, rupees } from "@/lib/api/funds";
import { getManagedEvents } from "@/lib/api/events";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import { PaymentsPanel } from "@/components/funds/payments-panel";
import { LedgerPanel } from "@/components/funds/ledger-panel";
import { ClaimsPanel } from "@/components/funds/claims-panel";
import type { FundsSummary } from "@/lib/api/types";

type Tab = "payments" | "ledger" | "claims";
const TABS: Array<{ value: Tab; label: string }> = [
  { value: "payments", label: "Payments to check" },
  { value: "ledger", label: "Ledger" },
  { value: "claims", label: "Expense claims" },
];

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";

/** The treasurer's desk: what came in, what went out, and what needs a decision. */
export default function ClubFundsPage() {
  const { state } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { id: clubId } = useParams<{ id: string }>();
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>(() => {
    const asked = searchParams.get("tab") as Tab | null;
    return asked && TABS.some((t) => t.value === asked) ? asked : "payments";
  });
  const [summary, setSummary] = useState<FundsSummary | null>(null);
  const [events, setEvents] = useState<Array<{ id: string; title: string }>>([]);
  const [denied, setDenied] = useState<string | null>(null);

  const refresh = useCallback(() => {
    getFundsSummary(clubId).then(setSummary).catch(() => {});
  }, [clubId]);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace("/login");
  }, [state.status, router]);

  useEffect(() => {
    if (state.status !== "authenticated") return;
    getFundsSummary(clubId)
      .then(setSummary)
      .catch((err) => setDenied(extractErrorMessage(err)));
    getManagedEvents()
      .then((evs) => setEvents(evs.filter((e) => e.club_id === clubId).map((e) => ({ id: e.id, title: e.title }))))
      .catch(() => {});
  }, [state.status, clubId, toast]);

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl px-5 py-8 flex flex-col gap-6">
        <div>
          <Link href={`/clubs/${clubId}`} className="text-xs font-medium text-text-secondary hover:text-primary">&larr; Back to club</Link>
          <h1 className="mt-2 text-2xl font-bold text-text-primary">Club funds</h1>
        </div>

        {denied && <p className="text-sm text-red-600">{denied}</p>}

        {summary && (
          <>
            {(!summary.funds_enabled || !summary.upi_id) && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 text-sm text-amber-900">
                {!summary.funds_enabled
                  ? "Club funds is switched off, so paid events can't collect over UPI. "
                  : "No UPI ID is set, so paid events can't collect over UPI. "}
                <Link href={`/manage/clubs/${clubId}/settings`} className="font-semibold underline">Open settings</Link>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ["Balance", rupees(summary.balance_paise), summary.balance_paise < 0 ? "text-red-600" : "text-text-primary"],
                ["Received", rupees(summary.income_paise), "text-emerald-700"],
                ["Spent", rupees(summary.expense_paise), "text-text-primary"],
                ["To check", String(summary.payments_to_check), summary.payments_to_check ? "text-amber-700" : "text-text-primary"],
              ].map(([label, value, tone]) => (
                <div key={label} className={`${card} p-4`}>
                  <p className="text-xs text-text-secondary">{label}</p>
                  <p className={`mt-1 text-xl font-bold ${tone}`}>{value}</p>
                </div>
              ))}
            </div>

            <nav className="flex gap-2 overflow-x-auto">
              {TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTab(t.value)}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                    tab === t.value ? "bg-navy text-white" : "bg-surface-card text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {t.label}
                  {t.value === "payments" && summary.payments_to_check > 0 && ` (${summary.payments_to_check})`}
                  {t.value === "claims" && summary.reimbursements_open > 0 && ` (${summary.reimbursements_open})`}
                </button>
              ))}
            </nav>

            {tab === "payments" && <PaymentsPanel clubId={clubId} onChanged={refresh} />}
            {tab === "ledger" && <LedgerPanel clubId={clubId} events={events} onChanged={refresh} />}
            {tab === "claims" && <ClaimsPanel clubId={clubId} events={events} onChanged={refresh} />}
          </>
        )}
      </div>
    </main>
  );
}
