"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { leagueMonthLabel, type LeagueDraft, type LeagueCategoryDraft, type LeagueMatch } from "@/lib/league-draft";
import type { LeagueMatchResult } from "@/lib/league-match-results";

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function LeagueMatchResultsAdmin({ draft, onSaved, onDirtyChange }: {
  draft: LeagueDraft; onSaved: () => Promise<void>; onDirtyChange: (dirty: boolean) => void;
}) {
  const [categoryKey, setCategoryKey] = useState("");
  const [month, setMonth] = useState(0);
  const [matchId, setMatchId] = useState("");
  const [results, setResults] = useState<LeagueMatchResult[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { onDirtyChange(dirty || busy); }, [dirty, busy, onDirtyChange]);
  const supabase = getSupabaseBrowserClient();
  useEffect(() => {
    let active = true;
    supabase?.rpc("read_league_match_results", { p_id: draft.id }).then(({ data, error }) => {
      if (!active) return;
      if (error) setError(error.message); else { setResults(data as LeagueMatchResult[]); setLoaded(true); setError(null); }
    });
    return () => { active = false; };
  }, [draft.id, draft.revision, supabase]);
  const category = draft.categories.find(item => item.key === categoryKey) ?? draft.categories[0];
  const matches = category?.matches.filter(match => match.month_index === month) ?? [];
  const match = matches.find(item => item.id === matchId) ?? matches[0];
  const result = results.find(item => item.match_id === match?.id);
  async function save(data: FormData) {
    if (!match || !supabase || busy) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const { data: saved, error: failure } = await supabase.rpc("save_league_match_result", {
        p_id: draft.id, p_match_id: match.id, p_expected_revision: draft.revision,
        p_played_at: new Date(String(data.get("played_at"))).toISOString(),
        p_winner_entry_id: data.get("winner"), p_score: data.get("score"), p_venue: data.get("venue"),
      });
      if (failure) {
        setError(failure.message);
        return;
      }
      setDirty(false);
      setResults(saved as LeagueMatchResult[]);
      setMessage("Maç sonucu kaydedildi. Bu ligin Maçlar sekmesinde görünecek.");
      await onSaved();
    } catch {
      setError("Maç sonucu doğrulanamadı. Güncel kaydı yeniden yükleyin.");
    } finally {
      setBusy(false);
    }
  }
  return <details className="mb-5 min-w-0 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-4">
    <summary className="cursor-pointer font-bold">Lig maç sonuçları</summary>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="min-w-0 text-sm">Kategori<select className="input mt-1" value={category?.key ?? ""} disabled={busy || dirty} onChange={event => { setCategoryKey(event.target.value); setMatchId(""); }}>{draft.categories.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}</select></label>
      <label className="text-sm">Fikstür ayı<select className="input mt-1" value={month} disabled={busy || dirty} onChange={event => { setMonth(Number(event.target.value)); setMatchId(""); }}>{Array.from({ length: draft.month_count }, (_, index) => <option key={index} value={index}>{leagueMonthLabel(index, draft.season_start)}</option>)}</select></label>
      <label className="min-w-0 text-sm sm:col-span-2">Maç<select className="input mt-1" value={match?.id ?? ""} disabled={busy || dirty} onChange={event => setMatchId(event.target.value)}>{matches.map(item => <option key={item.id} value={item.id}>Grup {item.group_number} · {category.entrants.find(e => e.id === item.player1_entry_id)?.display_name} / {category.entrants.find(e => e.id === item.player2_entry_id)?.display_name}{results.some(r => r.match_id === item.id) ? " · Sonuç kayıtlı" : ""}</option>)}</select></label>
    </div>
    {!loaded ? (!error && <p className="mt-3 text-sm" role="status">Sonuçlar yükleniyor…</p>) : match && category ? <ResultForm key={`${match.id}:${result?.played_at}:${result?.score}:${result?.winner_entry_id}`} category={category} match={match} result={result} busy={busy} dirty={dirty} onDirtyChange={setDirty} onSave={save} /> : <p className="mt-3 text-sm">Bu ay için fikstür yok.</p>}
    {error ? <p role="alert" className="mt-3 text-sm text-[var(--theme-warning-text)]">{error}</p> : null}
    {message ? <p role="status" className="mt-3 text-sm">{message}</p> : null}
  </details>;
}

function ResultForm({ category, match, result, busy, dirty, onDirtyChange, onSave }: {
  dirty: boolean; onDirtyChange: (dirty: boolean) => void;
  category: LeagueCategoryDraft; match: LeagueMatch; result?: LeagueMatchResult; busy: boolean; onSave: (data: FormData) => Promise<void>;
}) {
  const [playedAt] = useState(() => localDateTime(result?.played_at ?? new Date().toISOString()));
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void onSave(new FormData(event.currentTarget)); }
  return <form onSubmit={submit} onChange={() => onDirtyChange(true)} onReset={() => onDirtyChange(false)}>
    <fieldset disabled={busy} className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
    <label className="min-w-0 text-sm">Oynandığı tarih ve saat<input className="input mt-1" type="datetime-local" name="played_at" defaultValue={playedAt} required /></label>
    <label className="min-w-0 text-sm">Kazanan<select className="input mt-1" name="winner" defaultValue={result?.winner_entry_id ?? match.player1_entry_id}>{[match.player1_entry_id, match.player2_entry_id].map(id => <option key={id} value={id}>{category.entrants.find(entry => entry.id === id)?.display_name}</option>)}</select></label>
    <label className="text-sm">Skor<input className="input mt-1" name="score" defaultValue={result?.score ?? ""} required maxLength={120} placeholder="6-4 6-3" /></label>
    <label className="text-sm">Yer / kort<input className="input mt-1" name="venue" defaultValue={result?.venue ?? ""} maxLength={120} /></label>
    <button className="primary-button sm:col-span-2" type="submit" disabled={busy}>{result ? "Maç sonucunu güncelle" : "Maç sonucunu kaydet"}</button>
    {dirty ? <button className="secondary-button sm:col-span-2" type="reset">Geri al</button> : null}
    </fieldset>
  </form>;
}
