import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

/** A college as anyone may see it. */
export interface College {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  city: string | null;
  state: string | null;
  location: string | null;
  logo_url: string | null;
  is_verified: boolean;
}

export async function getCollege(slug: string): Promise<College> {
  const res = await apiClient.get<ApiEnvelope<College>>(`/colleges/${slug}`);
  return res.data.data;
}

export async function searchColleges(q?: string): Promise<College[]> {
  const res = await apiClient.get<ApiEnvelope<College[]>>("/colleges", { params: q ? { q } : {} });
  return res.data.data;
}
