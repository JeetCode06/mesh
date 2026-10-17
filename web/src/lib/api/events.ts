import { apiClient } from "./client";
import type { ApiEnvelope, Event, EventAudience, EventContact, EventVisibility, FormAnswers, FormQuestion, OrganiserRegistration, PaginatedResult, Registration, CalendarEvent, CohostView } from "./types";

export interface EventsQuery {
  page?: number;
  limit?: number;
  timeframe?: "today" | "this_week" | "this_month" | "upcoming";
  category?: string;
  /** A college's slug; leave out for every college. */
  college?: string;
  /** A state, e.g. "Kerala". */
  state?: string;
  /** Only events open to every college. */
  open?: boolean;
}

export async function getEvents(query: EventsQuery = {}): Promise<PaginatedResult<Event>> {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(query.limit));
  if (query.timeframe) params.set("timeframe", query.timeframe);
  if (query.category) params.set("category", query.category);
  if (query.college) params.set("college", query.college);
  if (query.state) params.set("state", query.state);
  if (query.open) params.set("open", "true");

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
  status?: "draft" | "published" | "cancelled" | "completed";
  isOnline?: boolean;
  meetingLink?: string;
  venueRoomId?: string | null;
  contacts?: EventContact[];
  visibility?: EventVisibility;
  audience?: EventAudience;
  audienceCollegeIds?: string[];
  /** A fest the club hosts or partners in; null to leave one. */
  festId?: string | null;
  registrationForm?: FormQuestion[];
  requiresApproval?: boolean;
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

export async function getEventRegistrations(
  eventId: string,
): Promise<{ form: FormQuestion[]; registrations: OrganiserRegistration[] }> {
  const res = await apiClient.get<ApiEnvelope<{ form: FormQuestion[]; registrations: OrganiserRegistration[] }>>(
    `/events/${eventId}/registrations`,
  );
  return res.data.data;
}

export async function reviewRegistration(eventId: string, registrationId: string, approve: boolean): Promise<Registration> {
  const res = await apiClient.patch<ApiEnvelope<Registration>>(
    `/events/${eventId}/registrations/${registrationId}/review`,
    { approve },
  );
  return res.data.data;
}

/** Registers the signed-in user, with answers to the event's form if it has one. */
export async function registerForEvent(eventId: string, answers?: FormAnswers) {
  const res = await apiClient.post<ApiEnvelope<Registration | { message: string; position: number }>>(
    "/registrations",
    { eventId, ...(answers ? { answers } : {}) },
  );
  return res.data.data;
}

/** All events, drafts included, of the clubs the user runs. */
export async function getManagedEvents(): Promise<Event[]> {
  const res = await apiClient.get<ApiEnvelope<Event[]>>("/events/managed");
  return res.data.data;
}

// ── Shared calendar and co-hosting ──

export async function getCalendar(from: Date, to: Date, college?: string): Promise<CalendarEvent[]> {
  const res = await apiClient.get<ApiEnvelope<CalendarEvent[]>>("/events/calendar", {
    params: { from: from.toISOString(), to: to.toISOString(), ...(college ? { college } : {}) },
  });
  return res.data.data;
}

export async function getCohosts(eventId: string): Promise<CohostView> {
  const res = await apiClient.get<ApiEnvelope<CohostView>>(`/events/${eventId}/cohosts`);
  return res.data.data;
}

export async function inviteCohost(eventId: string, clubId: string): Promise<CohostView> {
  const res = await apiClient.post<ApiEnvelope<CohostView>>(`/events/${eventId}/cohosts`, { club_id: clubId });
  return res.data.data;
}

export async function acceptCohost(eventId: string, clubId: string): Promise<CohostView> {
  const res = await apiClient.post<ApiEnvelope<CohostView>>(`/events/${eventId}/cohosts/${clubId}/accept`);
  return res.data.data;
}

/** The host removes a co-host, or the invited club declines or leaves. */
export async function removeCohost(eventId: string, clubId: string): Promise<CohostView> {
  const res = await apiClient.delete<ApiEnvelope<CohostView>>(`/events/${eventId}/cohosts/${clubId}`);
  return res.data.data;
}
