import { apiClient } from "./client";
import type {
  ApiEnvelope,
  Application,
  ApplicationStatus,
  FormAnswers,
  FormQuestion,
  PaginatedResult,
  RecruitmentPeriod,
  RecruitmentStatus,
} from "./types";

export async function getRecruitmentPeriods(clubId: string): Promise<RecruitmentPeriod[]> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<RecruitmentPeriod>>>(`/clubs/${clubId}/recruitment`, {
    params: { limit: 50 },
  });
  return res.data.data.data;
}

export async function createRecruitmentPeriod(
  clubId: string,
  data: {
    title: string;
    description?: string;
    application_form: FormQuestion[];
    opens_at: string;
    closes_at: string;
    max_applicants?: number;
  },
): Promise<RecruitmentPeriod> {
  const res = await apiClient.post<ApiEnvelope<RecruitmentPeriod>>(`/clubs/${clubId}/recruitment`, data);
  return res.data.data;
}

export async function setRecruitmentStatus(periodId: string, status: RecruitmentStatus): Promise<RecruitmentPeriod> {
  const res = await apiClient.patch<ApiEnvelope<RecruitmentPeriod>>(`/recruitment/${periodId}/status`, { status });
  return res.data.data;
}

export async function applyToRecruitment(periodId: string, answers: FormAnswers): Promise<Application> {
  const res = await apiClient.post<ApiEnvelope<Application>>(`/recruitment/${periodId}/apply`, { answers });
  return res.data.data;
}

export async function getApplications(periodId: string, status?: ApplicationStatus): Promise<PaginatedResult<Application>> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<Application>>>(`/recruitment/${periodId}/applications`, {
    params: { limit: 500, ...(status ? { status } : {}) },
  });
  return res.data.data;
}

export async function reviewApplication(
  applicationId: string,
  status: ApplicationStatus,
  reviewer_note?: string,
): Promise<Application> {
  const res = await apiClient.patch<ApiEnvelope<Application>>(`/applications/${applicationId}/status`, {
    status,
    ...(reviewer_note ? { reviewer_note } : {}),
  });
  return res.data.data;
}

export async function getMyApplications(): Promise<Application[]> {
  const res = await apiClient.get<ApiEnvelope<PaginatedResult<Application>>>("/recruitment/my-applications", {
    params: { limit: 100 },
  });
  return res.data.data.data;
}
