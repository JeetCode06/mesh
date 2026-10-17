import { apiClient } from "./client";
import type { ApiEnvelope, EventAudience } from "./types";

/** A run of events under one name, hosted by one club with partners. */
export interface FestSummary {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  /** yyyy-mm-dd */
  starts_on: string;
  /** yyyy-mm-dd */
  ends_on: string;
  banner_url: string | null;
  status: "draft" | "published";
  host_club_id: string;
  host?: { id: string; name: string };
  college?: { slug: string; short_name: string; name?: string } | null;
}

export interface Fest extends FestSummary {
  host: { id: string; name: string };
  partners: Array<{
    club: { id: string; name: string; college: { slug: string; short_name: string } | null };
    status: "invited" | "accepted";
    /** The viewer is on this club's core team. */
    mine: boolean;
  }>;
  events: Array<{
    id: string;
    title: string;
    start_time: string;
    end_time: string;
    venue: string | null;
    is_online: boolean;
    audience: EventAudience;
    poster_url: string | null;
    club: { id: string; name: string } | null;
  }>;
  can_manage: boolean;
  can_add_events: boolean;
}

export interface FestInput {
  name: string;
  tagline?: string;
  description?: string;
  startsOn: string;
  endsOn: string;
  bannerUrl?: string;
  status?: "draft" | "published";
}

export async function getFests(opts: { college?: string; past?: boolean } = {}): Promise<FestSummary[]> {
  const res = await apiClient.get<ApiEnvelope<FestSummary[]>>("/fests", {
    params: { ...(opts.college ? { college: opts.college } : {}), ...(opts.past ? { past: "true" } : {}) },
  });
  return res.data.data;
}

export async function getFest(id: string): Promise<Fest> {
  const res = await apiClient.get<ApiEnvelope<Fest>>(`/fests/${id}`);
  return res.data.data;
}

export async function getFestsForClub(clubId: string): Promise<FestSummary[]> {
  const res = await apiClient.get<ApiEnvelope<FestSummary[]>>(`/fests/for-club/${clubId}`);
  return res.data.data;
}

export async function createFest(clubId: string, input: FestInput): Promise<Fest> {
  const res = await apiClient.post<ApiEnvelope<Fest>>("/fests", { clubId, ...input });
  return res.data.data;
}

export async function updateFest(id: string, input: Partial<FestInput>): Promise<Fest> {
  const res = await apiClient.patch<ApiEnvelope<Fest>>(`/fests/${id}`, input);
  return res.data.data;
}

export async function inviteFestPartner(festId: string, clubId: string): Promise<Fest> {
  const res = await apiClient.post<ApiEnvelope<Fest>>(`/fests/${festId}/clubs`, { club_id: clubId });
  return res.data.data;
}

export async function acceptFestInvite(festId: string, clubId: string): Promise<Fest> {
  const res = await apiClient.post<ApiEnvelope<Fest>>(`/fests/${festId}/clubs/${clubId}/accept`);
  return res.data.data;
}

export async function removeFestPartner(festId: string, clubId: string): Promise<Fest> {
  const res = await apiClient.delete<ApiEnvelope<Fest>>(`/fests/${festId}/clubs/${clubId}`);
  return res.data.data;
}
