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
