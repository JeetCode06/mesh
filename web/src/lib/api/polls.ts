import { apiClient } from "./client";
import type { ActivePoll, ApiEnvelope, Poll } from "./types";

export async function getEventPolls(eventId: string): Promise<Poll[]> {
  const res = await apiClient.get<ApiEnvelope<Poll[]>>(`/events/${eventId}/polls`);
  return res.data.data;
}

export async function createPoll(eventId: string, question: string, options: string[]): Promise<Poll> {
  const res = await apiClient.post<ApiEnvelope<Poll>>("/polls", { eventId, question, options });
  return res.data.data;
}

export async function setPollActive(pollId: string, active: boolean): Promise<void> {
  await apiClient.patch(`/polls/${pollId}/${active ? "activate" : "deactivate"}`);
}

export async function deletePoll(pollId: string): Promise<void> {
  await apiClient.delete(`/polls/${pollId}`);
}

export async function getActivePoll(eventId: string): Promise<ActivePoll | null> {
  const res = await apiClient.get<ApiEnvelope<ActivePoll | null>>(`/events/${eventId}/polls/active`);
  return res.data.data;
}

export async function votePoll(pollId: string, optionIndex: number): Promise<void> {
  await apiClient.post(`/polls/${pollId}/vote`, { optionIndex });
}
