import { apiClient } from "./client";
import type { ApiEnvelope, MyPointsResult, PointDispute, ActivityPointRule, MembershipConfirmation } from "./types";

export async function getMyPoints(): Promise<MyPointsResult> {
  const res = await apiClient.get<ApiEnvelope<MyPointsResult>>("/activity-points/mine");
  return res.data.data;
}

export async function getMyClaims(): Promise<PointDispute[]> {
  const res = await apiClient.get<ApiEnvelope<PointDispute[]>>("/activity-points/claims/mine");
  return res.data.data;
}

export async function getRules(): Promise<ActivityPointRule[]> {
  const res = await apiClient.get<ApiEnvelope<{ data: ActivityPointRule[] }>>("/activity-points/rules");
  return res.data.data.data;
}

export async function submitClaim(data: {
  activityDetails: string;
  proofUrl?: string;
  claimedActivityType: string;
  semester?: string;
}): Promise<PointDispute> {
  const res = await apiClient.post<ApiEnvelope<PointDispute>>("/activity-points/claims", data);
  return res.data.data;
}

export async function getPendingMembershipConfirmations(semester: string): Promise<MembershipConfirmation[]> {
  const res = await apiClient.get<ApiEnvelope<MembershipConfirmation[]>>(
    `/clubs/my/pending-confirmations?semester=${encodeURIComponent(semester)}`
  );
  return res.data.data;
}

export async function confirmSemesterMembership(clubId: string, semester: string): Promise<PointDispute> {
  const res = await apiClient.post<ApiEnvelope<PointDispute>>(
    `/clubs/${clubId}/confirm-semester?semester=${encodeURIComponent(semester)}`
  );
  return res.data.data;
}

/** Downloads the record to take to a faculty advisor (.docx). */
export async function downloadPointsReport(): Promise<void> {
  const res = await apiClient.get<Blob>("/activity-points/report", { responseType: "blob" });
  const disposition = String(res.headers["content-disposition"] ?? "");
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "activity-points.docx";
  const url = URL.createObjectURL(res.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
