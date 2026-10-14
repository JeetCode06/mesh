import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

export const API_SCOPES = [
  { value: "events:read", label: "Events", hint: "All your club's events, members-only ones included" },
  { value: "registrations:read", label: "Registrations", hint: "Who registered, with emails and form answers" },
  { value: "members:read", label: "Members", hint: "Your roster with roles and positions" },
] as const;

export const WEBHOOK_EVENTS = [
  { value: "event.published", label: "An event is published" },
  { value: "registration.created", label: "Someone registers" },
  { value: "recruitment.application", label: "Someone applies to join" },
] as const;

export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface WebhookRow {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  failures: number;
  last_status: number | null;
  last_delivery_at: string | null;
  created_at: string;
}

export interface DeliveryRow {
  id: string;
  attempt: number;
  event: string;
  status_code: number | null;
  ok: boolean;
  error: string | null;
  duration_ms: number | null;
  created_at: string;
}

export async function listApiKeys(clubId: string): Promise<ApiKeyRow[]> {
  return (await apiClient.get<ApiEnvelope<ApiKeyRow[]>>(`/clubs/${clubId}/api-keys`)).data.data;
}

export async function createApiKey(clubId: string, name: string, scopes: string[]): Promise<ApiKeyRow & { key: string }> {
  return (await apiClient.post<ApiEnvelope<ApiKeyRow & { key: string }>>(`/clubs/${clubId}/api-keys`, { name, scopes })).data.data;
}

export async function revokeApiKey(id: string): Promise<void> {
  await apiClient.delete(`/api-keys/${id}`);
}

export async function listWebhooks(clubId: string): Promise<WebhookRow[]> {
  return (await apiClient.get<ApiEnvelope<WebhookRow[]>>(`/clubs/${clubId}/webhooks`)).data.data;
}

export async function createWebhook(clubId: string, url: string, events: string[]): Promise<WebhookRow & { secret: string }> {
  return (await apiClient.post<ApiEnvelope<WebhookRow & { secret: string }>>(`/clubs/${clubId}/webhooks`, { url, events })).data.data;
}

export async function updateWebhook(id: string, patch: { active?: boolean; events?: string[]; url?: string }): Promise<WebhookRow> {
  return (await apiClient.patch<ApiEnvelope<WebhookRow>>(`/webhooks/${id}`, patch)).data.data;
}

export async function deleteWebhook(id: string): Promise<void> {
  await apiClient.delete(`/webhooks/${id}`);
}

export async function pingWebhook(id: string): Promise<void> {
  await apiClient.post(`/webhooks/${id}/ping`);
}

export async function listDeliveries(id: string): Promise<DeliveryRow[]> {
  return (await apiClient.get<ApiEnvelope<DeliveryRow[]>>(`/webhooks/${id}/deliveries`)).data.data;
}
