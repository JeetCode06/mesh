import { apiClient } from "./client";
import type { ApiEnvelope, Category } from "./types";

export async function getCategories(): Promise<Category[]> {
  const res = await apiClient.get<ApiEnvelope<Category[]>>("/categories");
  return res.data.data;
}
