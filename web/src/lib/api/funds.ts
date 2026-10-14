import { apiClient } from "./client";
import type {
  ApiEnvelope,
  BudgetView,
  ClaimStatus,
  ExpenseClaim,
  FundsSummary,
  LedgerRow,
  MoneyKind,
  PaymentToCheck,
  UpiPayment,
} from "./types";

/** Rupees for display: ₹1,250 or ₹49.50. */
export function rupees(paise: number): string {
  const r = paise / 100;
  return `₹${r.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** "1,250.50" typed by a person, to paise; null when it isn't an amount. */
export function toPaise(input: string): number | null {
  const clean = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const paise = Math.round(Number(clean) * 100);
  return paise > 0 ? paise : null;
}

/** Saves a downloaded file under the name the server gave it. */
function saveBlob(data: Blob, disposition: unknown, fallback: string) {
  const filename = /filename="([^"]+)"/.exec(String(disposition ?? ""))?.[1] ?? fallback;
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// ── Paying for a ticket ──

export async function getTicketPayment(registrationId: string): Promise<UpiPayment> {
  const res = await apiClient.get<ApiEnvelope<UpiPayment>>(`/registrations/${registrationId}/payment`);
  return res.data.data;
}

export async function submitUtr(registrationId: string, utr: string): Promise<UpiPayment> {
  const res = await apiClient.post<ApiEnvelope<UpiPayment>>(`/registrations/${registrationId}/utr`, { utr });
  return res.data.data;
}

// ── Treasurer ──

export async function getFundsSummary(clubId: string): Promise<FundsSummary> {
  const res = await apiClient.get<ApiEnvelope<FundsSummary>>(`/clubs/${clubId}/funds`);
  return res.data.data;
}

export async function getPaymentsToCheck(clubId: string): Promise<PaymentToCheck[]> {
  const res = await apiClient.get<ApiEnvelope<PaymentToCheck[]>>(`/clubs/${clubId}/payments`);
  return res.data.data;
}

export async function confirmPayments(clubId: string, ids: string[]): Promise<{ confirmed: number; skipped: string[] }> {
  const res = await apiClient.post<ApiEnvelope<{ confirmed: number; skipped: string[] }>>(
    `/clubs/${clubId}/payments/confirm`,
    { registration_ids: ids },
  );
  return res.data.data;
}

export async function rejectPayment(clubId: string, registrationId: string, reason: string): Promise<void> {
  await apiClient.post(`/clubs/${clubId}/payments/${registrationId}/reject`, { reason });
}

export async function getLedger(clubId: string, filter: { event_id?: string } = {}): Promise<LedgerRow[]> {
  const res = await apiClient.get<ApiEnvelope<LedgerRow[]>>(`/clubs/${clubId}/ledger`, { params: filter });
  return res.data.data;
}

export async function addLedgerEntry(
  clubId: string,
  entry: {
    kind: MoneyKind;
    category: string;
    amount_paise: number;
    description: string;
    occurred_on: string;
    event_id?: string;
    receipt_url?: string;
  },
): Promise<void> {
  await apiClient.post(`/clubs/${clubId}/ledger`, entry);
}

export async function deleteLedgerEntry(entryId: string): Promise<void> {
  await apiClient.delete(`/ledger/${entryId}`);
}

export async function downloadLedgerCsv(clubId: string): Promise<void> {
  const res = await apiClient.get<Blob>(`/clubs/${clubId}/ledger.csv`, { responseType: "blob" });
  saveBlob(res.data, res.headers["content-disposition"], "ledger.csv");
}

// ── Budgets ──

export async function getBudget(eventId: string): Promise<BudgetView> {
  const res = await apiClient.get<ApiEnvelope<BudgetView>>(`/events/${eventId}/budget`);
  return res.data.data;
}

export async function saveBudget(
  eventId: string,
  lines: Array<{ kind: MoneyKind; category: string; planned_paise: number; note?: string }>,
): Promise<BudgetView> {
  const res = await apiClient.put<ApiEnvelope<BudgetView>>(`/events/${eventId}/budget`, { lines });
  return res.data.data;
}

// ── Expense claims ──

export async function getClaims(clubId: string): Promise<{ can_decide: boolean; claims: ExpenseClaim[] }> {
  const res = await apiClient.get<ApiEnvelope<{ can_decide: boolean; claims: ExpenseClaim[] }>>(
    `/clubs/${clubId}/reimbursements`,
  );
  return res.data.data;
}

export async function submitClaim(
  clubId: string,
  claim: { amount_paise: number; category: string; description: string; event_id?: string; receipt_url?: string },
): Promise<void> {
  await apiClient.post(`/clubs/${clubId}/reimbursements`, claim);
}

export async function decideClaim(claimId: string, status: Exclude<ClaimStatus, "pending">, note?: string): Promise<void> {
  await apiClient.patch(`/reimbursements/${claimId}`, { status, ...(note ? { note } : {}) });
}

export async function setHandlesMoney(clubId: string, userId: string, allowed: boolean): Promise<void> {
  await apiClient.patch(`/clubs/${clubId}/members/${userId}/funds`, { can_manage_funds: allowed });
}
