"use client";

import { useState } from "react";
import { defiligDateTimeInput, type DefiligChallenge, type DefiligCommand } from "@/lib/defilig";
import { emptyTournamentScoreSetForm, tournamentSetType, validateTournamentScore, type TournamentScoreSetFormState } from "@/lib/tournament-scoring";
import type { TournamentScoreSet } from "@/lib/types";
import { defiligButton } from "./styles";

export function DefiligResultForm({ challenge: c, aName, bName, manager, busy, command }: { challenge: DefiligChallenge; aName: string; bName: string; manager: boolean; busy: boolean; command: DefiligCommand }) {
  const [kind, setKind] = useState(c.result_kind ?? "normal");
  const [winner, setWinner] = useState(c.winner_id ?? c.challenger_id);
  const [played, setPlayed] = useState(() => defiligDateTimeInput(c.played_at ?? undefined));
  const [error, setError] = useState<string | null>(null);
  const [forms, setForms] = useState<TournamentScoreSetFormState[]>(() => Array.from({ length: c.rules.best_of_sets }, (_, i) => {
    const set = c.score_sets?.[i]; return set ? { player1_score: String(set.player1_score), player2_score: String(set.player2_score), player1_tiebreak: set.player1_tiebreak === null ? "" : String(set.player1_tiebreak), player2_tiebreak: set.player2_tiebreak === null ? "" : String(set.player2_tiebreak) } : emptyTournamentScoreSetForm();
  }));
  function change(index: number, key: keyof TournamentScoreSetFormState, value: string) { setForms(current => current.map((row, i) => i === index ? { ...row, [key]: value } : row)); }
  return <form className="mt-4 space-y-3 border-t border-[var(--theme-border)] pt-4" onSubmit={event => {
    event.preventDefault(); setError(null); const f = new FormData(event.currentTarget);
    const trimmed = forms.slice(); while (trimmed.length && Object.values(trimmed[trimmed.length - 1]).every(v => v === "")) trimmed.pop();
    const sets: TournamentScoreSet[] = kind === "walkover" ? [] : trimmed.map((row, i) => ({ set_number: i + 1, type: tournamentSetType(c.rules, i), player1_score: row.player1_score === "" ? NaN : Number(row.player1_score), player2_score: row.player2_score === "" ? NaN : Number(row.player2_score), player1_tiebreak: row.player1_tiebreak === "" ? null : Number(row.player1_tiebreak), player2_tiebreak: row.player2_tiebreak === "" ? null : Number(row.player2_tiebreak) }));
    let winnerId = winner;
    if (kind !== "walkover") {
      const validation = validateTournamentScore(c.rules, sets, kind === "retired" ? { retiredWinnerSide: winner === c.challenger_id ? 1 : 2 } : {});
      if (validation.error || validation.winnerSide === null) { setError(validation.error ?? "Skor geçersiz."); return; }
      winnerId = validation.winnerSide === 1 ? c.challenger_id : c.defender_id;
    }
    void command("report", { challenge_id: c.id, winner_id: winnerId, played_at: new Date(played).toISOString(), score_sets: sets, result_kind: kind, result_note: f.get("note") });
  }}>
    <label className="block text-sm">Sonuç türü<select className="input mt-1" value={kind} onChange={e => setKind(e.target.value as DefiligChallenge["result_kind"])}><option value="normal">Oynanmış maç</option><option value="retired">Maçta terk (Ret)</option><option value="walkover">Hükmen (W/O)</option></select></label>
    {kind !== "normal" ? <label className="block text-sm">Kazanan<select className="input mt-1" value={winner} onChange={e => setWinner(e.target.value)}><option value={c.challenger_id}>{aName}</option><option value={c.defender_id}>{bName}</option></select></label> : null}
    {kind !== "walkover" ? <div className="space-y-3"><div className="grid grid-cols-2 gap-2 text-center text-xs font-semibold"><span className="break-words">{aName}</span><span className="break-words">{bName}</span></div>{forms.map((row, i) => <div key={i} className="rounded-md bg-[var(--theme-muted-surface)] p-3"><p className="mb-2 text-xs font-bold">{i + 1}. set{tournamentSetType(c.rules, i) === "match_tiebreak" ? " · Maç tie-breaki" : ""}</p><div className="grid grid-cols-2 gap-2"><input aria-label={`${i + 1}. set ilk oyuncu oyun/puan`} className="input" type="number" min={0} max={199} value={row.player1_score} onChange={e => change(i, "player1_score", e.target.value)} /><input aria-label={`${i + 1}. set ikinci oyuncu oyun/puan`} className="input" type="number" min={0} max={199} value={row.player2_score} onChange={e => change(i, "player2_score", e.target.value)} /></div>{tournamentSetType(c.rules, i) === "regular" && Math.max(Number(row.player1_score), Number(row.player2_score)) === c.rules.set_games_to_win + 1 && Math.min(Number(row.player1_score), Number(row.player2_score)) === c.rules.set_games_to_win ? <div className="mt-2 grid grid-cols-2 gap-2"><label className="text-xs">Tie-break puanı<input aria-label={`${i + 1}. set ilk oyuncu tie-break`} className="input mt-1" type="number" min={0} max={199} value={row.player1_tiebreak} onChange={e => change(i, "player1_tiebreak", e.target.value)} /></label><label className="text-xs">Tie-break puanı<input aria-label={`${i + 1}. set ikinci oyuncu tie-break`} className="input mt-1" type="number" min={0} max={199} value={row.player2_tiebreak} onChange={e => change(i, "player2_tiebreak", e.target.value)} /></label></div> : null}</div>)}</div> : null}
    <label className="block min-w-0 text-sm">Oynandığı tarih ve saat<input type="datetime-local" required className="input mt-1" value={played} onChange={e => setPlayed(e.target.value)} /></label>
    <label className="block text-sm">{kind === "normal" ? "Not (isteğe bağlı)" : "Hükmen / terk gerekçesi"}<textarea className="input mt-1" name="note" required={kind !== "normal"} minLength={kind === "normal" ? undefined : 3} maxLength={500} defaultValue={c.result_note ?? ""} /></label>
    {error ? <p role="alert" className="text-sm text-[var(--theme-warning-text)]">{error}</p> : null}
    <button type="submit" className={defiligButton} disabled={busy}>{manager ? "Sonucu kesinleştir" : "Sonucu rakip onayına gönder"}</button>
  </form>;
}
