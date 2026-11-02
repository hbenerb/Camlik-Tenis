import type { CompetitionMatch } from "./competition-matches";
export type LeagueMatchResult = {
  league_id: string; match_id: string; category_key: string; category_name: string; group_number: number;
  player1_entry_id: string; player2_entry_id: string; player1_name: string; player2_name: string;
  played_at: string; winner_entry_id: string; score: string; venue: string | null;
};
export function leagueResultMatches(results: LeagueMatchResult[]): CompetitionMatch[] {
  return results.map(result => ({
    id: result.match_id, categoryId: result.category_key, categoryName: result.category_name, groupNumber: result.group_number,
    player1: result.player1_name, player2: result.player2_name,
    winner: result.winner_entry_id === result.player1_entry_id ? result.player1_name : result.player2_name,
    playedAt: result.played_at, score: result.score, venue: result.venue,
  }));
}
