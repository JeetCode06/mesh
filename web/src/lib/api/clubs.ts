import { apiClient } from "./client";
import type { ApiEnvelope, Club, ClubDetail, ClubMember, ClubRole, ClubSettings, PaginatedResult } from "./types";
import type { Event } from "./types";

export async function getClubs(
  page = 1,
  limit = 30,
  /** A college's slug; leave out for every college. */
  college?: string,
  /** Part of a club's name. */
  q?: string,
): Promise<PaginatedResult<Club>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<Club>>>(
    "/clubs",
    { params: { page, limit, ...(college ? { college } : {}), ...(q ? { q } : {}) } },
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

export interface MyMembership {
  role: string;
  position?: string | null;
  /** Leads always; core members the leads trusted with the club's money. */
  can_manage_funds?: boolean;
}

export async function getMyMembership(clubId: string): Promise<MyMembership | null> {
  const res = await apiClient.get<ApiEnvelope<MyMembership | null>>(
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

export async function getClubMembers(clubId: string, page = 1, limit = 100): Promise<PaginatedResult<ClubMember>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<ClubMember>>>(
    `/clubs/${clubId}/members`,
    { params: { page, limit } },
  );
  return res.data.data;
}

export async function assignRole(clubId: string, userId: string, role: ClubRole): Promise<void> {
  await apiClient.patch(`/clubs/${clubId}/members/${userId}/role`, { role });
}

export async function setPosition(clubId: string, userId: string, position: string | null): Promise<void> {
  await apiClient.patch(`/clubs/${clubId}/members/${userId}/position`, { position });
}

export async function updateClubSettings(clubId: string, settings: ClubSettings): Promise<Club> {
  const res = await apiClient.patch<ApiEnvelope<Club>>(`/clubs/${clubId}/settings`, settings);
  return res.data.data;
}

export async function updateClub(clubId: string, data: { name?: string; description?: string }): Promise<Club> {
  const res = await apiClient.patch<ApiEnvelope<Club>>(`/clubs/${clubId}`, data);
  return res.data.data;
}
