import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

export type CertificateCheck =
  | { valid: false; revoked?: boolean; code?: string; issued_to?: string | null; event?: string | null; event_date?: string | null; club?: string | null; issued_at?: string }
  | { valid: true; revoked: false; code: string; issued_to: string | null; event: string | null; event_date: string | null; club: string | null; issued_at: string };

/** Public: no sign-in needed. */
export async function verifyCertificate(code: string): Promise<CertificateCheck> {
  const res = await apiClient.get<ApiEnvelope<CertificateCheck>>(`/certificates/verify/${encodeURIComponent(code.trim())}`);
  return res.data.data;
}

export interface MyCertificate {
  id: string;
  verification_code: string | null;
  revoked: boolean;
  issued_at: string;
  registration: { event: { id: string; title: string; start_time: string } };
}

export async function getMyCertificates(): Promise<MyCertificate[]> {
  const res = await apiClient.get<ApiEnvelope<MyCertificate[]>>("/certificates/my-certs");
  return res.data.data;
}

/** Downloads the PDF through the API (owner only). */
export async function downloadCertificate(id: string, name: string): Promise<void> {
  const res = await apiClient.get<Blob>(`/certificates/${id}/download`, { responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^a-z0-9]+/gi, "_")}_certificate.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
