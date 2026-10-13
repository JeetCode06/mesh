import { apiClient } from "./client";
import type { ApiEnvelope, TeamInvite, TeamView } from "./types";

export async function getMyTeamForEvent(eventId: string): Promise<TeamView | null> {
  const res = await apiClient.get<ApiEnvelope<TeamView | null>>(`/teams/event/${eventId}/mine`);
  return res.data.data;
}

export async function createTeam(eventId: string, name: string): Promise<TeamView | null> {
  const res = await apiClient.post<ApiEnvelope<TeamView | null>>("/teams", { eventId, name });
  return res.data.data;
}

export async function inviteToTeam(teamId: string, email: string): Promise<string> {
  const res = await apiClient.post<ApiEnvelope<{ message: string }>>(`/teams/${teamId}/invite`, { email });
  return res.data.data.message;
}

export async function getTeamInvites(): Promise<TeamInvite[]> {
  const res = await apiClient.get<ApiEnvelope<TeamInvite[]>>("/teams/invites/pending");
  return res.data.data;
}

export async function answerTeamInvite(inviteId: string, accept: boolean): Promise<void> {
  await apiClient.patch(`/teams/members/${inviteId}/${accept ? "accept" : "reject"}`);
}

/** Leave a team, or as captain remove someone. */
export async function removeTeamMember(memberId: string): Promise<void> {
  await apiClient.delete(`/teams/members/${memberId}`);
}
