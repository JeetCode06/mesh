import { apiClient } from "./client";
import type { ApiEnvelope, EventFeedbackSummary, MyFeedback } from "./types";

export async function getEventFeedback(eventId: string): Promise<EventFeedbackSummary> {
  const res = await apiClient.get<ApiEnvelope<EventFeedbackSummary>>(`/feedback/event/${eventId}`, {
    params: { limit: 200 },
  });
  return res.data.data;
}

export async function getMyFeedback(eventId: string): Promise<{ attended: boolean; feedback: MyFeedback | null }> {
  const res = await apiClient.get<ApiEnvelope<{ attended: boolean; feedback: MyFeedback | null }>>(
    `/feedback/event/${eventId}/mine`,
  );
  return res.data.data;
}

export async function sendFeedback(eventId: string, rating: number, comment?: string): Promise<MyFeedback> {
  const res = await apiClient.post<ApiEnvelope<MyFeedback>>("/feedback", {
    eventId,
    rating,
    ...(comment ? { comment } : {}),
  });
  return res.data.data;
}
