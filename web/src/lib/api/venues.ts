import { apiClient } from "./client";
import type { ApiEnvelope, RoomClash, VenueBuilding } from "./types";

export async function getVenues(): Promise<VenueBuilding[]> {
  const res = await apiClient.get<ApiEnvelope<VenueBuilding[]>>("/venues");
  return res.data.data;
}

export async function checkRoom(
  roomId: string,
  start: string,
  end: string,
  ignoreEventId?: string,
): Promise<{ available: boolean; clashes: RoomClash[] }> {
  const res = await apiClient.get<ApiEnvelope<{ available: boolean; clashes: RoomClash[] }>>("/venues/availability", {
    params: { room_id: roomId, start, end, ...(ignoreEventId ? { ignore_event_id: ignoreEventId } : {}) },
  });
  return res.data.data;
}

/** Adds a room at your college (club leads and core teams); the building is created if new. */
export async function addRoom(input: { building: string; name: string; capacity?: number }): Promise<{ id: string }> {
  const res = await apiClient.post<ApiEnvelope<{ id: string }>>("/venues/rooms", input);
  return res.data.data;
}
