import { apiClient } from "./client";
import type { ApiEnvelope, EventFormat, LibraryTemplate, TemplateKind } from "./types";

export async function getLibrary(filter: { kind?: TemplateKind; q?: string } = {}): Promise<LibraryTemplate[]> {
  const res = await apiClient.get<ApiEnvelope<LibraryTemplate[]>>("/library", { params: filter });
  return res.data.data;
}

export async function getLibraryTemplate(id: string): Promise<LibraryTemplate> {
  const res = await apiClient.get<ApiEnvelope<LibraryTemplate>>(`/library/${id}`);
  return res.data.data;
}

export async function publishTemplate(
  clubId: string,
  body: {
    kind: TemplateKind;
    name: string;
    description?: string;
    questions?: unknown[];
    kit_id?: string;
    event_id?: string;
  },
): Promise<LibraryTemplate> {
  const res = await apiClient.post<ApiEnvelope<LibraryTemplate>>(`/clubs/${clubId}/library`, body);
  return res.data.data;
}

export async function deleteTemplate(id: string): Promise<void> {
  await apiClient.delete(`/library/${id}`);
}

/** Puts a template to work for a club; the response depends on the kind. */
export async function applyTemplate(
  id: string,
  body: { club_id: string; event_id?: string },
): Promise<{ questions?: unknown[]; kit_id?: string; event_id?: string; format?: EventFormat }> {
  const res = await apiClient.post<ApiEnvelope<{ questions?: unknown[]; kit_id?: string; event_id?: string; format?: EventFormat }>>(
    `/library/${id}/use`,
    body,
  );
  return res.data.data;
}
