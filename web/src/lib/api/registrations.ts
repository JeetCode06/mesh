import { apiClient } from "./client";
import type {
  ApiEnvelope,
  PaginatedResult,
  Registration,
} from "./types";

export async function register(eventId: string): Promise<Registration> {
  const res = await apiClient.post<ApiEnvelope<Registration>>("/registrations", {
    eventId,
  });
  return res.data.data;
}

export async function getMyTickets(
  page = 1,
  limit = 20,
): Promise<PaginatedResult<Registration>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<Registration>>>(
    "/registrations/my-tickets",
    { params: { page, limit } },
  );
  return res.data.data;
}

export async function getTicket(id: string): Promise<Registration> {
  const res = await apiClient.get<ApiEnvelope<Registration>>(
    `/registrations/${id}`,
  );
  return res.data.data;
}

export async function getTicketQr(id: string): Promise<string> {
  const res = await apiClient.get<ApiEnvelope<{ qrCode: string }>>(
    `/registrations/${id}/qr`,
  );
  return res.data.data.qrCode;
}

export async function cancelRegistration(id: string): Promise<void> {
  await apiClient.delete(`/registrations/${id}`);
}

