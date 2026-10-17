import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

/** One thing judges mark, out of `max`. */
export interface Criterion {
  id: string;
  label: string;
  max: number;
}

export interface CompetitionInfo {
  rubric: Criterion[];
  submissions_close_at: string | null;
  results_published_at: string | null;
}

export interface Entry {
  id: string;
  title: string;
  summary: string | null;
  links: string[];
  has_file: boolean;
  updated_at: string;
}

/** What organisers see: entries ranked by their average score. */
export interface CompetitionBoard {
  competition: CompetitionInfo | null;
  out_of?: number;
  entries?: Array<Entry & { file_url: string | null; entrant: string; judged_by: number; average: number | null }>;
  judges?: Array<{ id: string; name: string; email: string; scored: number }>;
  awards?: Array<{ id: string; title: string; rank: number | null; submission_id: string | null }>;
}

/** What a participant sees: the rubric and their (team's) entry. */
export interface MyCompetition {
  competition: CompetitionInfo | null;
  registered?: boolean;
  open?: boolean;
  entry?: (Entry & { file_url: string | null }) | null;
}

export interface Results {
  published: boolean;
  awards: Array<{
    title: string;
    rank: number | null;
    entry: { title: string; team: string | null } | null;
    people: Array<{ id: string; name: string }>;
  }>;
}

export interface JudgeSheet {
  judge: { name: string };
  event: { id: string; title: string };
  rubric: Criterion[];
  locked: boolean;
  entries: Array<
    Entry & {
      file_link: string | null;
      my_score: { marks: Record<string, number>; total: string; comment: string | null } | null;
    }
  >;
}

export interface EntryInput {
  title: string;
  summary?: string;
  links?: string[];
  file_url?: string | null;
}

export interface Award {
  submission_id: string;
  title: string;
  rank?: number;
}

export async function getCompetitionBoard(eventId: string): Promise<CompetitionBoard> {
  const res = await apiClient.get<ApiEnvelope<CompetitionBoard>>(`/events/${eventId}/competition/manage`);
  return res.data.data;
}

export async function setupCompetition(
  eventId: string,
  rubric: Array<{ label: string; max: number }>,
  closesAt: string | null,
): Promise<CompetitionBoard> {
  const res = await apiClient.put<ApiEnvelope<CompetitionBoard>>(`/events/${eventId}/competition`, {
    rubric,
    ...(closesAt ? { submissions_close_at: closesAt } : {}),
  });
  return res.data.data;
}

export async function addJudge(eventId: string, name: string, email: string): Promise<{ id: string; link: string }> {
  const res = await apiClient.post<ApiEnvelope<{ id: string; link: string }>>(`/events/${eventId}/judges`, { name, email });
  return res.data.data;
}

export async function removeJudge(eventId: string, judgeId: string): Promise<CompetitionBoard> {
  const res = await apiClient.delete<ApiEnvelope<CompetitionBoard>>(`/events/${eventId}/judges/${judgeId}`);
  return res.data.data;
}

export async function publishResults(eventId: string, awards: Award[]): Promise<Results> {
  const res = await apiClient.post<ApiEnvelope<Results>>(`/events/${eventId}/results`, { awards });
  return res.data.data;
}

export async function getMyCompetition(eventId: string): Promise<MyCompetition> {
  const res = await apiClient.get<ApiEnvelope<MyCompetition>>(`/events/${eventId}/competition`);
  return res.data.data;
}

export async function submitEntry(eventId: string, input: EntryInput): Promise<MyCompetition> {
  const res = await apiClient.put<ApiEnvelope<MyCompetition>>(`/events/${eventId}/submission`, input);
  return res.data.data;
}

export async function getResults(eventId: string): Promise<Results> {
  const res = await apiClient.get<ApiEnvelope<Results>>(`/events/${eventId}/results`);
  return res.data.data;
}

export async function getJudgeSheet(token: string): Promise<JudgeSheet> {
  const res = await apiClient.get<ApiEnvelope<JudgeSheet>>(`/judging/${encodeURIComponent(token)}`);
  return res.data.data;
}

export async function scoreEntry(
  token: string,
  submissionId: string,
  marks: Record<string, number>,
  comment?: string,
): Promise<JudgeSheet> {
  const res = await apiClient.put<ApiEnvelope<JudgeSheet>>(
    `/judging/${encodeURIComponent(token)}/scores/${submissionId}`,
    { marks, ...(comment ? { comment } : {}) },
  );
  return res.data.data;
}
