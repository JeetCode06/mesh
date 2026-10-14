"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getBudget, rupees, saveBudget, toPaise } from "@/lib/api/funds";
import { extractErrorMessage } from "@/lib/api/client";
import { useToast } from "@/components/toast";
import type { BudgetView, Event, MoneyKind } from "@/lib/api/types";

const card = "rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]";
const field = "h-9 rounded-lg border border-divider bg-surface-card px-2 text-sm outline-none focus:border-primary";

type Draft = { kind: MoneyKind; category: string; amount: string; note: string };

const toDraft = (b: BudgetView): Draft[] =>
  b.lines.map((l) => ({ kind: l.kind, category: l.category, amount: String(l.planned_paise / 100), note: l.note ?? "" }));

/** What the event plans to spend and bring in, against what the ledger shows. */
export function BudgetTab({ event }: { event: Event }) {
  const { toast } = useToast();
  const [budget, setBudget] = useState<BudgetView | null>(null);
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getBudget(event.id)
      .then(setBudget)
      .catch((err) => toast(extractErrorMessage(err), "error"));
  }, [event.id, toast]);

  async function save() {
    if (!draft) return;
    const lines = [];
    for (const d of draft) {
      if (!d.category.trim()) continue;
      const paise = d.amount.trim() === "" || d.amount.trim() === "0" ? 0 : toPaise(d.amount);
      if (paise === null) return toast(`"${d.category}": enter the amount in rupees.`, "error");
      lines.push({ kind: d.kind, category: d.category.trim(), planned_paise: paise, ...(d.note.trim() ? { note: d.note.trim() } : {}) });
    }
    setSaving(true);
    try {
      setBudget(await saveBudget(event.id, lines));
      setDraft(null);
      toast("Budget saved.", "success");
    } catch (err) {
      toast(extractErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  if (!budget) return <div className={`${card} h-24 animate-pulse`} />;
  const t = budget.totals;
  const net = (i: number, e: number) => rupees(i - e).replace("₹-", "−₹");

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-secondary">
        Plan what the event will cost and bring in. Actual figures come from the club ledger: confirmed ticket payments,
        paid expense claims, and anything the treasurer records against this event.{" "}
        <Link href={`/manage/clubs/${event.club_id}/funds?tab=ledger`} className="text-primary">Open the ledger</Link>
      </p>

      <div className="grid grid-cols-3 gap-3">
        {[
          ["Spending", rupees(t.planned_expense), rupees(t.actual_expense)],
          ["Income", rupees(t.planned_income), rupees(t.actual_income)],
          ["Net", net(t.planned_income, t.planned_expense), net(t.actual_income, t.actual_expense)],
        ].map(([label, planned, actual]) => (
          <div key={label} className={`${card} p-3`}>
            <p className="text-xs text-text-secondary">{label}</p>
            <p className="mt-1 text-lg font-bold text-text-primary">{actual}</p>
            <p className="text-xs text-text-secondary">planned {planned}</p>
          </div>
        ))}
      </div>

      {draft ? (
        <div className={`${card} p-4 space-y-2`}>
          {draft.map((d, i) => (
            <div key={i} className="grid gap-2 grid-cols-[6.5rem_1fr_6rem_auto] items-center">
              <select value={d.kind} onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, kind: e.target.value as MoneyKind } : x)))} className={field} aria-label="Spending or income">
                <option value="expense">Spending</option>
                <option value="income">Income</option>
              </select>
              <input value={d.category} onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))} placeholder="Category, e.g. Food" maxLength={60} className={field} aria-label="Category" />
              <input value={d.amount} onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} inputMode="decimal" placeholder="₹" className={field} aria-label="Planned amount in rupees" />
              <button type="button" onClick={() => setDraft(draft.filter((_, j) => j !== i))} className="text-xs text-text-secondary hover:text-red-600">Remove</button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button type="button" onClick={() => setDraft([...draft, { kind: "expense", category: "", amount: "", note: "" }])} className="text-sm font-medium text-primary">
              + Add line
            </button>
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-divider px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="button" disabled={saving} onClick={() => void save()} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                Save budget
              </button>
            </div>
          </div>
          <p className="text-xs text-text-secondary">Use the same category names as the ledger so actual amounts line up.</p>
        </div>
      ) : (
        <div className={card}>
          {budget.lines.length === 0 && budget.unplanned.length === 0 ? (
            <p className="p-6 text-center text-sm text-text-secondary">No budget yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-text-secondary border-b border-divider">
                  <th className="px-4 py-2 font-medium">Category</th>
                  <th className="px-4 py-2 font-medium text-right">Planned</th>
                  <th className="px-4 py-2 font-medium text-right">Actual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-divider">
                {budget.lines.map((l) => {
                  const over = l.kind === "expense" && l.actual_paise > l.planned_paise;
                  return (
                    <tr key={l.id}>
                      <td className="px-4 py-2 text-text-primary">
                        {l.category} <span className="text-xs text-text-secondary">{l.kind === "income" ? "income" : ""}</span>
                      </td>
                      <td className="px-4 py-2 text-right text-text-secondary">{rupees(l.planned_paise)}</td>
                      <td className={`px-4 py-2 text-right font-medium ${over ? "text-red-600" : "text-text-primary"}`}>{rupees(l.actual_paise)}</td>
                    </tr>
                  );
                })}
                {budget.unplanned.map((u) => (
                  <tr key={`${u.kind}:${u.category}`}>
                    <td className="px-4 py-2 text-text-primary">
                      {u.category} <span className="text-xs text-amber-700">not in the plan</span>
                    </td>
                    <td className="px-4 py-2 text-right text-text-secondary">–</td>
                    <td className="px-4 py-2 text-right font-medium text-text-primary">{rupees(u.actual_paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {budget.can_edit && (
            <div className="border-t border-divider px-4 py-3">
              <button
                type="button"
                onClick={() => setDraft(budget.lines.length ? toDraft(budget) : [{ kind: "expense", category: "", amount: "", note: "" }])}
                className="text-sm font-medium text-primary"
              >
                {budget.lines.length ? "Edit budget" : "Plan a budget"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
