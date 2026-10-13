import { apiClient } from "./client";
import type { ApiEnvelope, ConnectionState, PersonProfile, PersonSummary } from "./types";

export async function searchPeople(q: string): Promise<PersonSummary[]> {
  const res = await apiClient.get<ApiEnvelope<PersonSummary[]>>("/people/search", { params: { q } });
  return res.data.data;
}

export async function getPerson(id: string): Promise<PersonProfile> {
  const res = await apiClient.get<ApiEnvelope<PersonProfile>>(`/people/${id}`);
  return res.data.data;
}

export async function getConnections(): Promise<PersonSummary[]> {
  const res = await apiClient.get<ApiEnvelope<PersonSummary[]>>("/connections");
  return res.data.data;
}

export async function getConnectionRequests(): Promise<PersonSummary[]> {
  const res = await apiClient.get<ApiEnvelope<PersonSummary[]>>("/connections/requests");
  return res.data.data;
}

type StateResponse = ApiEnvelope<{ connection: ConnectionState }>;

export async function connect(userId: string): Promise<ConnectionState> {
  const res = await apiClient.post<StateResponse>(`/connections/${userId}`);
  return res.data.data.connection;
}

export async function acceptConnection(userId: string): Promise<ConnectionState> {
  const res = await apiClient.post<StateResponse>(`/connections/${userId}/accept`);
  return res.data.data.connection;
}

export async function removeConnection(userId: string): Promise<ConnectionState> {
  const res = await apiClient.delete<StateResponse>(`/connections/${userId}`);
  return res.data.data.connection;
}
