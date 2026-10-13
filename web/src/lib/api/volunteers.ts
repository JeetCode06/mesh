import { apiClient } from "./client";
import type { ApiEnvelope, MyShift, PaginatedResult, VolunteerAssignment, VolunteerStation } from "./types";

export async function getStations(eventId: string): Promise<VolunteerStation[]> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<VolunteerStation>>>(`/events/${eventId}/stations`, {
    params: { limit: 200 },
  });
  return res.data.data.data;
}

export async function createStation(
  eventId: string,
  data: { name: string; capacity?: number; startTime: string; endTime: string },
): Promise<VolunteerStation> {
  const res = await apiClient.post<ApiEnvelope<VolunteerStation>>(`/events/${eventId}/stations`, data);
  return res.data.data;
}

export async function deleteStation(stationId: string): Promise<void> {
  await apiClient.delete(`/stations/${stationId}`);
}

export async function assignToStation(stationId: string, userId: string, notes?: string): Promise<VolunteerAssignment> {
  const res = await apiClient.post<ApiEnvelope<VolunteerAssignment>>(`/stations/${stationId}/assign`, {
    userId,
    ...(notes ? { notes } : {}),
  });
  return res.data.data;
}

export async function removeAssignment(assignmentId: string): Promise<void> {
  await apiClient.delete(`/assignments/${assignmentId}`);
}

export async function getMyShifts(eventId: string): Promise<MyShift[]> {
  const res = await apiClient.get<ApiEnvelope<MyShift[]>>(`/events/${eventId}/my-assignment`);
  return res.data.data;
}

export async function confirmShift(assignmentId: string): Promise<void> {
  await apiClient.patch(`/assignments/${assignmentId}/confirm`);
}
