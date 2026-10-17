import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

export type BlockType = "about" | "text" | "stats" | "events" | "achievements" | "team" | "gallery" | "sponsors" | "links";

export interface PageItem {
  image_url?: string;
  label?: string;
  url?: string;
  value?: string;
}

/** One part of a club's page. */
export interface PageBlock {
  id: string;
  type: BlockType;
  title?: string;
  hidden?: boolean;
  body?: string;
  items?: PageItem[];
}

export interface Achievement {
  id: string;
  title: string;
  rank: number | null;
  description: string | null;
  proof_url: string | null;
  /** yyyy-mm-dd */
  awarded_on: string;
  event: { id: string; title: string } | null;
  /** Where it was won. */
  event_name: string | null;
  /** The club whose page shows it. */
  club: { id: string; name: string } | null;
  /** The club that ran the competition, for wins on Mesh. */
  awarded_by: { id: string; name: string } | null;
  from_competition: boolean;
  people: Array<{ id: string; name: string; avatar_url: string | null }>;
}

export interface TeamMember {
  user_id: string;
  name: string;
  avatar_url: string | null;
  role: "lead" | "core";
  position: string | null;
}

export interface ClubPage {
  blocks: PageBlock[];
  /** False while the club shows the default page. */
  customised: boolean;
  can_edit: boolean;
  team?: TeamMember[];
  achievements?: Achievement[];
}

export interface AchievementInput {
  title: string;
  event_name?: string;
  description?: string;
  awarded_on: string;
  rank?: number | null;
  proof_url?: string | null;
  user_ids?: string[];
}

export async function getClubPage(clubId: string): Promise<ClubPage> {
  const res = await apiClient.get<ApiEnvelope<ClubPage>>(`/clubs/${clubId}/page`);
  return res.data.data;
}

export async function saveClubPage(clubId: string, blocks: PageBlock[]): Promise<ClubPage> {
  const res = await apiClient.put<ApiEnvelope<ClubPage>>(`/clubs/${clubId}/page`, { blocks });
  return res.data.data;
}

export async function getClubAchievements(clubId: string): Promise<Achievement[]> {
  const res = await apiClient.get<ApiEnvelope<Achievement[]>>(`/clubs/${clubId}/achievements`);
  return res.data.data;
}

export async function getClaimableAchievements(clubId: string): Promise<Achievement[]> {
  const res = await apiClient.get<ApiEnvelope<Achievement[]>>(`/clubs/${clubId}/achievements/claimable`);
  return res.data.data;
}

export async function addAchievement(clubId: string, input: AchievementInput): Promise<Achievement> {
  const res = await apiClient.post<ApiEnvelope<Achievement>>(`/clubs/${clubId}/achievements`, input);
  return res.data.data;
}

export async function updateAchievement(id: string, input: Partial<AchievementInput>): Promise<Achievement> {
  const res = await apiClient.patch<ApiEnvelope<Achievement>>(`/achievements/${id}`, input);
  return res.data.data;
}

export async function removeAchievement(id: string): Promise<void> {
  await apiClient.delete(`/achievements/${id}`);
}

export async function creditAchievement(id: string, clubId: string): Promise<Achievement> {
  const res = await apiClient.post<ApiEnvelope<Achievement>>(`/achievements/${id}/credit`, { club_id: clubId });
  return res.data.data;
}

export async function getPersonAchievements(userId: string): Promise<Achievement[]> {
  const res = await apiClient.get<ApiEnvelope<Achievement[]>>(`/people/${userId}/achievements`);
  return res.data.data;
}

export async function getCollegeAchievements(slug: string): Promise<Achievement[]> {
  const res = await apiClient.get<ApiEnvelope<Achievement[]>>(`/colleges/${slug}/achievements`);
  return res.data.data;
}

/** Uploads a public image (a photo or a logo) and returns its link. */
export async function uploadImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Only image files are allowed.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Images can be up to 5 MB.");
  const fd = new FormData();
  fd.append("file", file);
  const res = await apiClient.post<ApiEnvelope<{ url: string }>>("/upload/image", fd, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data.data.url;
}
