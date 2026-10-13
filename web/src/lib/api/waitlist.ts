import { apiClient } from "./client";
import type { ApiEnvelope, PaginatedResult, WaitlistEntry, WaitlistPosition } from "./types";

export async function getMyWaitlistPosition(eventId: string): Promise<WaitlistPosition | null> {
  const res = await apiClient.get<ApiEnvelope<WaitlistPosition | null>>(`/waitlist/my-position/${eventId}`);
  return res.data.data;
}

export async function leaveWaitlist(entryId: string): Promise<void> {
  await apiClient.delete(`/waitlist/${entryId}`);
}

export async function getEventWaitlist(eventId: string): Promise<PaginatedResult<WaitlistEntry>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<WaitlistEntry>>>(`/waitlist/event/${eventId}`, {
    params: { limit: 500 },
  });
  return res.data.data;
}
