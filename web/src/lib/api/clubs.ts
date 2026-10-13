import { apiClient } from "./client";
import type { ApiEnvelope, Club, ClubDetail, PaginatedResult } from "./types";
import type { Event } from "./types";

export async function getClubs(
  page = 1,
  limit = 30,
): Promise<PaginatedResult<Club>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<Club>>>(
    "/clubs",
    { params: { page, limit } },
  );
  return res.data.data;
}

/** Starts a club. The caller becomes its first lead. */
export async function createClub(data: { name: string; description?: string }): Promise<Club> {
  const res = await apiClient.post<ApiEnvelope<Club>>("/clubs", data);
  return res.data.data;
}

export async function getClub(clubId: string): Promise<ClubDetail> {
  const res = await apiClient.get<ApiEnvelope<ClubDetail>>(`/clubs/${clubId}`);
  return res.data.data;
}

export async function getFollowedClubs(): Promise<Club[]> {
  const res = await apiClient.get<ApiEnvelope<Club[]>>("/clubs/following");
  return res.data.data;
}

export async function isFollowingClub(clubId: string): Promise<boolean> {
  const res = await apiClient.get<ApiEnvelope<{ following: boolean }>>(
    `/clubs/${clubId}/is-following`,
  );
  return res.data.data.following;
}

export async function getFollowerCount(clubId: string): Promise<number> {
  const res = await apiClient.get<ApiEnvelope<{ count: number }>>(
    `/clubs/${clubId}/followers/count`,
  );
  return res.data.data.count;
}

export async function followClub(clubId: string): Promise<void> {
  await apiClient.post(`/clubs/${clubId}/follow`);
}

export async function unfollowClub(clubId: string): Promise<void> {
  await apiClient.delete(`/clubs/${clubId}/follow`);
}

export async function joinClub(clubId: string): Promise<void> {
  await apiClient.post(`/clubs/${clubId}/join`);
}

export async function leaveClub(clubId: string): Promise<void> {
  await apiClient.delete(`/clubs/${clubId}/leave`);
}

export async function getMemberConfirmations(clubId: string, semester: string): Promise<import("./types").PointDispute[]> {
  const res = await apiClient.get<ApiEnvelope<import("./types").PointDispute[]>>(
    `/clubs/${clubId}/member-confirmations?semester=${encodeURIComponent(semester)}`
  );
  return res.data.data;
}

export async function verifyMember(clubId: string, disputeId: string): Promise<void> {
  await apiClient.patch(`/clubs/${clubId}/member-confirmations/${disputeId}/verify`);
}

export async function rejectMember(clubId: string, disputeId: string): Promise<void> {
  await apiClient.patch(`/clubs/${clubId}/member-confirmations/${disputeId}/reject`);
}

export async function getMyMemberships(): Promise<Array<{ club: import("./types").Club; role: string }>> {
  const res = await apiClient.get<import("./types").ApiEnvelope<Array<{ club: import("./types").Club; role: string }>>>("/clubs/my-memberships");
  return res.data.data;
}

export async function getMyMembership(clubId: string): Promise<{ role: string } | null> {
  const res = await apiClient.get<ApiEnvelope<{ role: string } | null>>(
    `/clubs/${clubId}/my-membership`,
  ).catch(() => null);
  return res?.data.data ?? null;
}

export async function getClubEvents(
  clubId: string,
  page = 1,
  limit = 10,
): Promise<PaginatedResult<Event>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<Event>>>(
    "/events",
    { params: { club_id: clubId, page, limit } },
  );
  return res.data.data;
}
