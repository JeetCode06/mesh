import { apiClient } from "./client";
import type { Announcement, ApiEnvelope, PaginatedResult } from "./types";

export async function getAnnouncements(clubId: string, page = 1): Promise<PaginatedResult<Announcement>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<Announcement>>>("/announcements", {
    params: { club_id: clubId, page, limit: 20 },
  });
  return res.data.data;
}

export async function postAnnouncement(data: { club_id: string; title: string; body?: string }): Promise<Announcement> {
  const res = await apiClient.post<ApiEnvelope<Announcement>>("/announcements", data);
  return res.data.data;
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await apiClient.delete(`/announcements/${id}`);
}
