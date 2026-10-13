import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

export interface CheckInResult {
  message: string;
  attendee: { name: string; email: string; event: string; checked_in_at: string; is_guest: boolean };
}

export async function scanTicket(qrHash: string): Promise<CheckInResult> {
  const res = await apiClient.post<ApiEnvelope<CheckInResult>>("/scan", { qr_hash: qrHash });
  return res.data.data;
}

export async function checkInRegistration(registrationId: string): Promise<CheckInResult> {
  const res = await apiClient.post<ApiEnvelope<CheckInResult>>(`/scan/registrations/${registrationId}`);
  return res.data.data;
}
