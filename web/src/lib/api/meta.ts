import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

/**
 * How this Mesh signs people in, and the college to show: the viewer's own,
 * or for someone signed out, the college the server was set up with (if any).
 */
export interface Meta {
  college: {
    id: string;
    slug: string;
    name: string;
    short_name: string;
    timezone: string;
    email_domains: string[];
    is_verified: boolean;
  } | null;
  programmes: Record<string, string>;
  departments: Record<string, string>;
  activity_points: {
    minimums: { institute: number; department: number; total: number };
  } | null;
  auth: { google_client_id: string | null; password_enabled: boolean };
  source_code_url: string | null;
  /** The terms and privacy policy version people agree to. */
  terms_version?: string;
  /** Who runs this Mesh, for the privacy policy and complaints. */
  operator?: { name: string | null; contact_email: string | null };
}

export async function getMeta(): Promise<Meta> {
  const res = await apiClient.get<ApiEnvelope<Meta>>("/meta");
  return res.data.data;
}
