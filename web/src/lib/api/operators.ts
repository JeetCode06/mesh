import { apiClient } from "./client";
import type { ApiEnvelope, Club } from "./types";

/** Whether the signed-in user runs this deployment (MESH_OPERATORS). */
export async function amOperator(): Promise<boolean> {
  const res = await apiClient.get<ApiEnvelope<{ is_operator: boolean }>>("/operators/me");
  return res.data.data.is_operator;
}

export async function setClubVerified(clubId: string, verified: boolean): Promise<Club> {
  const res = await apiClient.post<ApiEnvelope<Club>>(`/operators/clubs/${clubId}/verify`, { verified });
  return res.data.data;
}

/** A college as operators review it. */
export interface CollegeForReview {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  city: string | null;
  state: string | null;
  domains: string;
  is_verified: boolean;
  students: number;
  clubs: number;
  created_at: string;
}

export async function getCollegesForReview(): Promise<CollegeForReview[]> {
  const res = await apiClient.get<ApiEnvelope<CollegeForReview[]>>("/operators/colleges");
  return res.data.data;
}

export async function setCollegeVerified(id: string, verified: boolean): Promise<void> {
  await apiClient.post(`/operators/colleges/${id}/verify`, { verified });
}

export async function updateCollege(
  id: string,
  changes: Partial<Pick<CollegeForReview, "name" | "short_name" | "city" | "state">>,
): Promise<void> {
  await apiClient.patch(`/operators/colleges/${id}`, changes);
}

/** A club not yet verified, with who started it. */
export interface ClubForReview {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  college: string | null;
  college_verified: boolean | null;
  lead_id: string | null;
  lead_name: string | null;
  lead_email: string | null;
  members: string;
  events: string;
}

export async function getClubsForReview(): Promise<ClubForReview[]> {
  const res = await apiClient.get<ApiEnvelope<ClubForReview[]>>("/operators/clubs");
  return res.data.data;
}

/** Signs someone out on every device (for a hijacked or abusive account). */
export async function revokeSessions(userId: string): Promise<void> {
  await apiClient.post(`/operators/users/${userId}/revoke-sessions`);
}
