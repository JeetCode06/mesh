import { apiClient } from "./client";
import type { ApiEnvelope, PaginatedResult } from "./types";

export interface InboxItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export async function getInbox(page = 1): Promise<PaginatedResult<InboxItem>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<InboxItem>>>("/inbox", { params: { page } });
  return res.data.data;
}

export async function getUnreadCount(): Promise<number> {
  const res = await apiClient.get<ApiEnvelope<{ unread: number }>>("/inbox/unread-count");
  return res.data.data.unread;
}

/** With no ids, marks everything read. */
export async function markRead(ids?: string[]): Promise<void> {
  await apiClient.post("/inbox/read", ids ? { ids } : {});
}

export async function deleteInboxItem(id: string): Promise<void> {
  await apiClient.delete(`/inbox/${id}`);
}

export async function reportEvent(eventId: string, reason: string): Promise<void> {
  await apiClient.post(`/events/${eventId}/report`, { reason });
}

export interface OpenReport {
  id: string;
  reason: string;
  created_at: string;
  event: { id: string; title: string; status: string; club: string | null } | null;
  reporter: { id: string; name: string; email: string } | null;
}

export async function getOpenReports(): Promise<OpenReport[]> {
  const res = await apiClient.get<ApiEnvelope<OpenReport[]>>("/operators/reports");
  return res.data.data;
}

export async function resolveReport(id: string): Promise<void> {
  await apiClient.post(`/operators/reports/${id}/resolve`);
}
