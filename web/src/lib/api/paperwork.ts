import { apiClient } from "./client";
import type { ApiEnvelope, EventPaperwork, KitItem, PaperworkItem, PaperworkKit, PaperworkStatus } from "./types";

export async function getClubKits(
  clubId: string,
): Promise<{ college: PaperworkKit[]; club: PaperworkKit[]; letter_fields: string[] }> {
  const res = await apiClient.get<ApiEnvelope<{ college: PaperworkKit[]; club: PaperworkKit[]; letter_fields: string[] }>>(
    `/clubs/${clubId}/paperwork-kits`,
  );
  return res.data.data;
}

export async function saveKit(
  clubId: string,
  kit: { id?: string; name: string; description?: string | null; items: KitItem[]; is_shared?: boolean },
): Promise<PaperworkKit> {
  const body = { name: kit.name, description: kit.description ?? null, items: kit.items, is_shared: kit.is_shared ?? false };
  const res = kit.id
    ? await apiClient.put<ApiEnvelope<PaperworkKit>>(`/paperwork-kits/${kit.id}`, body)
    : await apiClient.post<ApiEnvelope<PaperworkKit>>(`/clubs/${clubId}/paperwork-kits`, body);
  return res.data.data;
}

export async function deleteKit(kitId: string): Promise<void> {
  await apiClient.delete(`/paperwork-kits/${kitId}`);
}

export async function getEventPaperwork(eventId: string): Promise<EventPaperwork> {
  const res = await apiClient.get<ApiEnvelope<EventPaperwork>>(`/events/${eventId}/paperwork`);
  return res.data.data;
}

export async function applyKit(eventId: string, kitId: string): Promise<EventPaperwork> {
  const res = await apiClient.post<ApiEnvelope<EventPaperwork>>(`/events/${eventId}/paperwork/apply-kit`, { kit_id: kitId });
  return res.data.data;
}

export async function addPaperwork(
  eventId: string,
  item: { title: string; signer: string; mandatory?: boolean; lead_days?: number },
): Promise<PaperworkItem> {
  const res = await apiClient.post<ApiEnvelope<PaperworkItem>>(`/events/${eventId}/paperwork`, item);
  return res.data.data;
}

export async function updatePaperwork(
  itemId: string,
  patch: Partial<{
    title: string;
    signer: string;
    mandatory: boolean;
    status: PaperworkStatus;
    due_at: string | null;
    assignee_id: string | null;
    notes: string | null;
    signed_scan_url: string | null;
    letter_template: string | null;
  }>,
): Promise<PaperworkItem> {
  const res = await apiClient.patch<ApiEnvelope<PaperworkItem>>(`/paperwork/${itemId}`, patch);
  return res.data.data;
}

export async function deletePaperwork(itemId: string): Promise<void> {
  await apiClient.delete(`/paperwork/${itemId}`);
}

/** Downloads the filled-in letter as a PDF. */
export async function downloadLetter(itemId: string): Promise<void> {
  const res = await apiClient.get<Blob>(`/paperwork/${itemId}/letter`, { responseType: "blob" });
  const disposition = String(res.headers["content-disposition"] ?? "");
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "letter.pdf";
  const url = URL.createObjectURL(res.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Uploads a private document (a signed scan, a proof) and returns its link. */
export async function uploadDocument(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await apiClient.post<ApiEnvelope<{ url: string }>>("/upload/document", fd, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data.data.url;
}
