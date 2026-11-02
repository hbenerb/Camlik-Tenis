export const DEFILIG_COLOR = "#ea580c";
export type DefiligSettings = {
  title: string; enabled: boolean; max_rank_gap: number; response_hours: number;
  match_days: number; revision: number; source_tournament_name: string; source_captured_at: string;
};
export type DefiligEntry = {
  id: string; ladder_id: string; display_name: string; player_ids: string[];
  player_names: string[]; rank: number; is_mine: boolean; can_receive: boolean;
};
export type DefiligChallenge = {
  id: string; ladder_id: string; challenger_id: string; defender_id: string;
  status: "pending" | "accepted" | "reported" | "disputed" | "completed" | "declined" | "canceled" | "expired";
  created_at: string; expires_at: string; play_by: string | null;
  proposed_at: string | null; venue: string | null; winner_id: string | null;
  played_at: string | null; completed_at: string | null;
  score: string | null; reported_by_entry_id: string | null;
  challenger_rank_before: number | null; defender_rank_before: number | null;
};
export type DefiligSnapshot = {
  settings: DefiligSettings; is_admin: boolean;
  ladders: { id: string; name: string; entries: DefiligEntry[] }[];
  accounts: { player_id: string; user_id: string }[];
  challenges: DefiligChallenge[];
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
  return entries.filter(entry => entry.ladder_id === challenger.ladder_id && entry.rank < challenger.rank &&
    challenger.rank - entry.rank <= gap && !entry.player_ids.some(id => challenger.player_ids.includes(id)));
}
