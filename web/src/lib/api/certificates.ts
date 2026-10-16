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
  /** The event can be missing if it was deleted. */
  registration: { event: { id: string; title: string; start_time: string } | null } | null;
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

/** A font certificate text can use; bundled fonts come with file names. */
export interface CertificateFontInfo {
  key: string;
  label: string;
  description: string;
  bold: boolean;
  built_in: boolean;
  files: { regular: string; bold: string } | null;
}

export async function getCertificateFonts(): Promise<CertificateFontInfo[]> {
  const res = await apiClient.get<ApiEnvelope<CertificateFontInfo[]>>("/certificate-fonts");
  return res.data.data;
}

/** Where the browser loads a bundled font file from. */
export function certificateFontUrl(file: string): string {
  return `${apiClient.defaults.baseURL}/certificate-fonts/${file}`;
}
