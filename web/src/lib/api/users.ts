import { apiClient } from "./client";
import type { ApiEnvelope, User } from "./types";

export interface OnboardData {
  name: string;
  department?: string;
  interest_category_ids?: string[];
  club_ids_to_follow?: string[];
}

export async function onboard(data: OnboardData): Promise<void> {
  await apiClient.patch("/users/me/onboard", data);
}

export interface UpdateProfileData {
  name?: string;
  avatar_url?: string;
  department?: string;
  batch_year?: number;
  phone?: string | null;
  show_phone?: boolean;
}

export async function updateProfile(
  userId: string,
  data: UpdateProfileData,
): Promise<User> {
  const res = await apiClient.patch<ApiEnvelope<User>>(
    `/users/${userId}`,
    data,
  );
  return res.data.data;
}

/** Everything Mesh holds about the signed-in person. */
export async function exportMyData(): Promise<Record<string, unknown>> {
  const res = await apiClient.get<ApiEnvelope<Record<string, unknown>>>("/users/me/export");
  return res.data.data;
}

/** Deletes the signed-in person's account; their sessions end at once. */
export async function deleteMyAccount(): Promise<void> {
  await apiClient.delete("/users/me");
}

/** Agrees to the given version of the terms and privacy policy. */
export async function acceptTerms(version: string): Promise<void> {
  await apiClient.post("/users/me/accept-terms", { version });
}
