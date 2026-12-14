export const DEFILIG_COLOR = "#2563eb";
export type DefiligSettings = {
  id: number; is_active: boolean; audience: import("./competition-catalog").Audience;
  title: string; enabled: boolean; max_rank_gap: number; response_hours: number;
  match_days: number; revision: number; source_tournament_name: string; source_captured_at: string;
  cooldown_days: number; allow_doubles: boolean; allow_join_requests: boolean; join_deadline: string; rules_text: string;
  scoring_rules: DefiligScoringRules;
};
export type DefiligEntry = {
  id: string; ladder_id: string; display_name: string; player_ids: string[];
  player_names: string[]; rank: number; is_mine: boolean; can_receive: boolean;
  is_active: boolean; unavailable: boolean;
};
export type DefiligChallenge = {
  id: string; ladder_id: string; challenger_id: string; defender_id: string;
  status: "pending" | "accepted" | "reported" | "disputed" | "completed" | "declined" | "canceled" | "expired";
  created_at: string; expires_at: string; play_by: string | null;
  proposed_at: string | null; venue: string | null; winner_id: string | null;
  played_at: string | null; completed_at: string | null;
  score: string | null; reported_by_entry_id: string | null;
  challenger_rank_before: number | null; defender_rank_before: number | null;
  rules: DefiligScoringRules; score_sets: import("./types").TournamentScoreSet[];
  result_kind: "normal" | "retired" | "walkover"; result_note: string | null; offer_message: string | null;
  challenger_name: string; defender_name: string; scheduled_at: string | null; schedule_confirmed: boolean;
  schedule_proposed_by_entry_id: string | null; rank_snapshot: string[] | null;
  messages: { id: string; user_id: string; full_name: string | null; body: string; created_at: string }[];
};
export type DefiligScoringRules = {
  best_of_sets: number; set_games_to_win: number; set_tiebreak_points: number;
  deciding_set_type: "regular" | "match_tiebreak"; deciding_match_tiebreak_points: number;
};
export type DefiligPlayer = { id: string; display_name: string; is_mine: boolean };
export type DefiligJoinRequest = { id: string; user_id: string; full_name: string | null; ladder_id: string; player_id: string | null; partner_user_id: string | null; status: "pending" | "approved" | "declined" };
export type DefiligCommand = (action: string, payload: Record<string, unknown>) => Promise<boolean>;
export type DefiligSnapshot = {
  settings: DefiligSettings; is_admin: boolean;
  ladders: { id: string; name: string; enabled: boolean; kind: "singles" | "doubles"; entries: DefiligEntry[] }[];
  accounts: { player_id: string; user_id: string }[];
  challenges: DefiligChallenge[];
  players: DefiligPlayer[]; inactive_entries: DefiligEntry[];
  absences: { player_id: string; starts_on: string; ends_on: string }[];
  join_requests: DefiligJoinRequest[];
  events: { id: number; action: string; actor_id: string; payload: Record<string, unknown>; created_at: string }[];
};
export const defiligStatusLabels: Record<DefiligChallenge["status"], string> = {
  pending: "Yanıt bekliyor", accepted: "Maç bekleniyor", reported: "Sonuç onay bekliyor",
  disputed: "Admin incelemesinde", completed: "Tamamlandı", declined: "Reddedildi",
  canceled: "İptal edildi", expired: "Süresi doldu",
};
export function isDefiligOpen(status: DefiligChallenge["status"]) {
  return ["pending", "accepted", "reported", "disputed"].includes(status);
}
export function defiligTargets(entries: DefiligEntry[], challenger: DefiligEntry | undefined, gap: number) {
  if (!challenger) return [];
  return entries.filter(entry => entry.is_active !== false && !entry.unavailable && entry.ladder_id === challenger.ladder_id && entry.rank < challenger.rank &&
    challenger.rank - entry.rank <= gap && !entry.player_ids.some(id => challenger.player_ids.includes(id)));
}
export function defiligDateTimeInput(value = new Date().toISOString()) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export function defiligDateLabel(value: string) {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(new Date(value));
}

export function defiligDeadlineLabel(date: string) {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "Europe/Istanbul" }).format(new Date(date));
}
