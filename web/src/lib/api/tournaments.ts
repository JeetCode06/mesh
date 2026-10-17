import { apiClient } from "./client";
import type { ApiEnvelope } from "./types";

export type TournamentFormat = "knockout" | "league";
export type MatchStatus = "scheduled" | "live" | "finished";

export interface MatchSide {
  id: string;
  name: string | null;
}

export interface TournamentMatch {
  id: string;
  round: number;
  position: number;
  home: MatchSide | null;
  away: MatchSide | null;
  /** A first-round knockout slot with no opponent; the home side goes through. */
  bye: boolean;
  home_score: number | null;
  away_score: number | null;
  status: MatchStatus;
  winner_id: string | null;
  starts_at: string | null;
  venue: string | null;
}

export interface StandingRow {
  entrant_id: string;
  name: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scored: number;
  conceded: number;
  difference: number;
  points: number;
}

export interface TournamentView {
  tournament: {
    format: TournamentFormat;
    sport: string | null;
    points: { win: number; draw: number; loss: number };
    drawn_at: string | null;
    finished_at: string | null;
  } | null;
  can_manage: boolean;
  can_score?: boolean;
  /** Organisers, before the tournament ends: who the draw would include. */
  candidates?: string[];
  entrants?: Array<{ id: string; name: string; seed: number }>;
  rounds?: Array<{ round: number; name: string; matches: TournamentMatch[] }>;
  standings?: StandingRow[];
  awards?: Array<{ title: string; rank: number }>;
}

export interface TournamentSetup {
  format: TournamentFormat;
  sport?: string;
  points_win?: number;
  points_draw?: number;
  points_loss?: number;
}

export async function getTournament(eventId: string): Promise<TournamentView> {
  const res = await apiClient.get<ApiEnvelope<TournamentView>>(`/events/${eventId}/tournament`);
  return res.data.data;
}

export async function setupTournament(eventId: string, input: TournamentSetup): Promise<TournamentView> {
  const res = await apiClient.put<ApiEnvelope<TournamentView>>(`/events/${eventId}/tournament`, input);
  return res.data.data;
}

export async function drawTournament(eventId: string, shuffle: boolean): Promise<TournamentView> {
  const res = await apiClient.post<ApiEnvelope<TournamentView>>(`/events/${eventId}/tournament/draw`, { shuffle });
  return res.data.data;
}

export async function finishTournament(eventId: string): Promise<TournamentView> {
  const res = await apiClient.post<ApiEnvelope<TournamentView>>(`/events/${eventId}/tournament/finish`);
  return res.data.data;
}

export async function updateMatch(matchId: string, input: { starts_at?: string | null; venue?: string | null }): Promise<TournamentView> {
  const res = await apiClient.patch<ApiEnvelope<TournamentView>>(`/matches/${matchId}`, input);
  return res.data.data;
}

export async function scoreMatch(
  matchId: string,
  input: { home_score: number; away_score: number; status: "live" | "finished"; winner?: "home" | "away" },
): Promise<TournamentView> {
  const res = await apiClient.put<ApiEnvelope<TournamentView>>(`/matches/${matchId}/score`, input);
  return res.data.data;
}
