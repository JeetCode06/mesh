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
