import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

/** Public facts about this deployment (GET /meta). */
export interface Meta {
  college: {
    name: string;
    short_name: string;
    location: string | null;
    timezone: string;
    email_domains: string[];
  };
  branding: { primary_color: string | null; logo_url: string | null };
  programmes: Record<string, string>;
  departments: Record<string, string>;
  activity_points: {
    minimums: { institute: number; department: number; total: number };
  } | null;
  auth: { google_client_id: string | null; password_enabled: boolean };
  source_code_url: string | null;
}

export async function getMeta(): Promise<Meta> {
  const res = await apiClient.get<ApiEnvelope<Meta>>("/meta");
  return res.data.data;
}
