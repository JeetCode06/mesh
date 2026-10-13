import { apiClient } from "./client";
import type { ApiEnvelope, PointDispute, StudentWithPoints } from "./types";

export async function getFaPendingDisputes(): Promise<PointDispute[]> {
  const res = await apiClient.get<ApiEnvelope<PointDispute[]>>("/faculty/disputes/pending");
  return res.data.data;
}

export async function reviewDispute(id: string, data: {
  status: "APPROVED" | "REJECTED";
  override_points?: number;
  reviewer_note?: string;
}): Promise<PointDispute> {
  const res = await apiClient.patch<ApiEnvelope<PointDispute>>(`/faculty/disputes/${id}`, data);
  return res.data.data;
}

export async function getStudentPoints(studentId: string): Promise<import("./types").MyPointsResult> {
  const res = await apiClient.get<ApiEnvelope<import("./types").MyPointsResult>>(
    `/activity-points/mine?userId=${studentId}`
  );
  return res.data.data;
}

export async function downloadAnnexureIII(studentId: string): Promise<Blob> {
  const res = await apiClient.get(`/faculty/students/${studentId}/annexure-iii`, {
    responseType: "blob",
  });
  return res.data as Blob;
}

export async function getFaCohortStudents(department: string, batchYear: number): Promise<StudentWithPoints[]> {
  const res = await apiClient.get<ApiEnvelope<StudentWithPoints[]>>(
    `/users?department=${encodeURIComponent(department)}&batch_year=${batchYear}&role=STUDENT&limit=500`
  );
  return res.data.data;
}
