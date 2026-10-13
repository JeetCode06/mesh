import { apiClient } from "./client";
import type { ApiEnvelope, Event, PaginatedResult } from "./types";

export interface EventsQuery {
  page?: number;
  limit?: number;
  timeframe?: "today" | "this_week" | "this_month" | "upcoming";
  category?: string;
}

export async function getEvents(query: EventsQuery = {}): Promise<PaginatedResult<Event>> {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(query.limit));
  if (query.timeframe) params.set("timeframe", query.timeframe);
  if (query.category) params.set("category", query.category);

  const response = await apiClient.get<ApiEnvelope<PaginatedResult<Event>>>(
    `/events?${params.toString()}`,
  );
  return response.data.data;
}

export async function getEvent(id: string): Promise<Event> {
  const response = await apiClient.get<ApiEnvelope<Event>>(`/events/${id}`);
  return response.data.data;
}

export interface CreateEventData {
  clubId: string;
  title: string;
  description?: string;
  capacity: number;
  startTime: string;
  endTime: string;
  venue?: string;
  price?: number;
  categoryId?: string;
  posterUrl?: string;
  allowTeams?: boolean;
  maxTeamSize?: number;
  status?: "draft" | "published";
}

export async function createEvent(data: CreateEventData): Promise<Event> {
  const response = await apiClient.post<ApiEnvelope<Event>>("/events", data);
  return response.data.data;
}

export async function updateEvent(id: string, data: Partial<CreateEventData>): Promise<Event> {
  const response = await apiClient.put<ApiEnvelope<Event>>(`/events/${id}`, data);
  return response.data.data;
}

export async function deleteEvent(id: string): Promise<void> {
  await apiClient.delete(`/events/${id}`);
}
