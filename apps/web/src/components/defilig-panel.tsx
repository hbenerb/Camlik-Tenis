"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Info, Plus } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { DEFILIG_COLOR, defiligStatusLabels, defiligTargets, isDefiligOpen, type DefiligChallenge, type DefiligEntry, type DefiligSnapshot } from "@/lib/defilig";
import { CompetitionDialog, CompetitionTabs } from "@/components/competition-ui";
import { CompetitionMatchHistory } from "@/components/competition-match-history";
import type { CompetitionMatch } from "@/lib/competition-matches";
import type { Profile } from "@/lib/types";

const orangeButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-[#ea580c] px-4 py-2 text-sm font-bold text-white hover:bg-[#f97316] disabled:opacity-40";
const box = "min-w-0 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-4 sm:p-5";
const dateLabel = (value: string) => new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(new Date(value));
type Command = (action: string, payload: Record<string, unknown>) => Promise<boolean>;

export function DefiligPanel({ userId, admin = false, settingsMode = false, members = [], onBack }: {
  userId: string; admin?: boolean; settingsMode?: boolean; members?: Profile[]; onBack?: () => void;
}) {
  const [snapshot, setSnapshot] = useState<DefiligSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState("");
  const [tab, setTab] = useState<"standings" | "matches">("standings");
  const [infoOpen, setInfoOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const mounted = useRef(false);
  const requestVersion = useRef(0);
  const mutating = useRef(false);
  const supabase = getSupabaseBrowserClient();
  const load = useCallback(async () => {
    if (!supabase || mutating.current) return;
    const version = ++requestVersion.current;
    const { data, error: failure } = await supabase.rpc("read_defilig");
    if (!mounted.current || version !== requestVersion.current) return;
    if (failure) setError(`Defilig yüklenemedi: ${failure.message}`);
    else { setSnapshot(data as DefiligSnapshot | null); setError(null); }
    setLoaded(true);
  }, [supabase]);
  useEffect(() => {
    mounted.current = true;
    const initialLoad = window.setTimeout(() => { void load(); }, 0);
    return () => { mounted.current = false; window.clearTimeout(initialLoad); };
  }, [load, userId]);
  const command: Command = async (action, payload) => {
    if (!supabase || !snapshot || mutating.current) return false;
    mutating.current = true;
    requestVersion.current++;
    setBusy(true); setError(null);
    const { data, error: failure } = await supabase.rpc("defilig_command", {
      p_action: action, p_payload: payload, p_expected_revision: snapshot.settings.revision,
    });
    mutating.current = false;
    if (!mounted.current) return false;
    setBusy(false);
    if (failure) { setError(failure.message); return false; }
    setSnapshot(data as DefiligSnapshot | null);
    return true;
  };
  if (loaded && !snapshot && !error && !admin) return null;
  const manager = admin && Boolean(snapshot?.is_admin);
  const ladder = snapshot?.ladders.find(item => item.id === category) ?? snapshot?.ladders[0];
  const entries = snapshot?.ladders.flatMap(item => item.entries) ?? [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const players = [...new Map(entries.flatMap(entry => entry.player_ids.map((id, index) => [id, entry.player_names[index]] as const))).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "tr"));

  return <section aria-label={settingsMode ? "Defilig yönetimi" : "Defilig"} className="min-w-0 space-y-4">
    <div className="flex items-center gap-2 sm:gap-3">
      {onBack ? <button type="button" className="secondary-button gap-2" onClick={onBack}><ArrowLeft size={16} /> Geri</button> : null}
      <h2 className="min-w-0 truncate text-xl font-bold">{admin ? snapshot?.settings.title ?? "Defilig" : "Defilig tekliflerim"}</h2>
      {admin ? <span className="shrink-0 text-xs text-[var(--theme-muted)]">Admin</span> : null}
      <button type="button" aria-label="Defilig hakkında" disabled={!snapshot} onClick={() => setInfoOpen(true)} className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--theme-muted)] hover:bg-[var(--theme-muted-surface)]"><Info aria-hidden="true" size={22} /></button>
    </div>
    {error ? <p role="alert" className={`${box} text-[var(--theme-warning-text)]`}>{error} <span>Güncel liste için üstteki sayfa yenileme düğmesini kullanın.</span></p> : null}
    {!loaded ? <p role="status">Defilig yükleniyor…</p> : null}
    {loaded && !snapshot && admin ? <p className={box}>Defilig listesi henüz hazırlanmadı.</p> : null}
    {snapshot ? <>
      <button type="button" className={`${orangeButton} w-full`} onClick={() => setOfferOpen(true)}><Plus size={18} aria-hidden="true" /> Maç Teklifi</button>
      <CompetitionTabs value={tab} onChange={setTab} color={DEFILIG_COLOR} />
      {infoOpen ? <CompetitionDialog title="Defilig hakkında" onClose={() => setInfoOpen(false)}>
      <div className={box}>
        <p className="text-sm leading-6">Kendi kategorinizde en fazla <strong>{snapshot.settings.max_rank_gap} sıra</strong> üstünüzdeki bir rakibe teklif verin. Alttaki oyuncu kazanırsa rakibinin sırasına yerleşir; aradakiler birer sıra aşağı kayar. Üstteki oyuncu kazanırsa sıralama korunur.</p>
        <p className="mt-2 text-xs text-[var(--theme-muted)]">Yanıt süresi: {snapshot.settings.response_hours} saat · Kabulden sonra maç süresi: {snapshot.settings.match_days} gün · Sonuç rakip onayıyla veya admin kararıyla kesinleşir.</p>
        {!snapshot.settings.enabled ? <p className="mt-2 text-sm font-semibold text-[var(--theme-defilig-text)]">Oyuncu teklifleri kapalı. Adminler listeyi ve maçları hazırlayabilir.</p> : null}
      </div>
      </CompetitionDialog> : null}
      {settingsMode && manager ? <>
        <DefiligSettingsForm snapshot={snapshot} busy={busy} command={command} />
        <details className={box}><summary className="cursor-pointer font-bold">Oyuncu hesaplarını eşleştir ({snapshot.accounts.length}/{players.length})</summary>
          <p className="my-3 text-sm text-[var(--theme-muted)]">Her turnuva oyuncusunu kendi uygulama hesabına bağlayın. Aynı kişi çiftler kategorilerinde de bu hesapla işlem yapar. Hesabı olmayan oyuncular listede kalır; adminler onlar adına maç yönetebilir.</p>
          <div className="space-y-3">{players.map(([id, name]) => <label key={id} className="grid items-center gap-2 text-sm sm:grid-cols-2"><span>{name}</span>
            <select aria-label={`${name} uygulama hesabı`} className="input min-w-0" disabled={busy} value={snapshot.accounts.find(a => a.player_id === id)?.user_id ?? ""}
              onChange={event => void command("link", { player_id: id, user_id: event.target.value })}>
              <option value="">Hesap eşleştirilmedi</option>{members.map(member => <option key={member.id} value={member.id}>{member.full_name ?? member.email}</option>)}
            </select></label>)}</div>
        </details>
      </> : null}
      {tab === "standings" ? <div className={box}>
        <label className="block text-sm font-semibold">Kategori<select className="input mt-2" value={ladder?.id ?? ""} onChange={event => setCategory(event.target.value)}>
          {snapshot.ladders.map(item => <option key={item.id} value={item.id}>{item.name} ({item.entries.length})</option>)}
        </select></label>
        <ol className="mt-4 divide-y divide-[var(--theme-border)]">{ladder?.entries.map((entry, index) => <li key={entry.id} className="flex min-w-0 items-center gap-3 py-3 text-sm">
          <span className="w-7 shrink-0 text-right font-bold text-[var(--theme-defilig-text)]">{entry.rank}.</span><span className="min-w-0 flex-1 break-words">{entry.display_name}{entry.is_mine ? <strong className="ml-2 text-xs">Siz</strong> : null}</span>
          {settingsMode && manager ? <div className="flex shrink-0 gap-1">{([-1, 1] as const).map(direction => <button type="button" key={direction} aria-label={`${entry.display_name} ${direction < 0 ? "yukarı" : "aşağı"} taşı`} className="secondary-button !min-h-9 !px-2" disabled={busy || index + direction < 0 || index + direction >= ladder.entries.length}
            onClick={() => { const ids = ladder.entries.map(e => e.id); [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]]; void command("reorder", { ladder_id: ladder.id, entry_ids: ids }); }}>
            {direction < 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}</button>)}</div> : null}
        </li>)}</ol>
      </div> : null}
      {tab === "matches" ? <CompetitionMatchHistory matches={snapshot.challenges.filter(c => c.status === "completed").map(c => ({
        id: c.id, categoryId: c.ladder_id, categoryName: snapshot.ladders.find(l => l.id === c.ladder_id)?.name ?? "Defilig",
        player1: byId.get(c.challenger_id)?.display_name ?? "Oyuncu", player2: byId.get(c.defender_id)?.display_name ?? "Oyuncu",
        winner: byId.get(c.winner_id ?? "")?.display_name ?? "", score: c.score ?? "", playedAt: c.played_at ?? c.completed_at,
        dateLabel: c.played_at ? undefined : "Sonuç tarihi", venue: c.venue,
      } satisfies CompetitionMatch))} categories={snapshot.ladders} color={DEFILIG_COLOR} /> : null}
      {offerOpen ? <CompetitionDialog title="Maç Teklifi" onClose={() => setOfferOpen(false)} busy={busy}>
        {error ? <p role="alert" className="text-sm text-[var(--theme-warning-text)]">{error}</p> : null}
        <label className="block text-sm font-semibold">Kategori<select className="input mt-1" value={ladder?.id ?? ""} onChange={event => setCategory(event.target.value)}>{snapshot.ladders.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {ladder ? <OfferForm key={ladder.id} entries={ladder.entries} snapshot={snapshot} manager={manager} busy={busy} command={command} /> : null}
        <h4 className="font-bold">Aktif teklifler ve maçlar</h4>
        {snapshot.challenges.filter(c => isDefiligOpen(c.status)).map(challenge => <ChallengeCard key={`${challenge.id}:${challenge.status}:${challenge.score ?? ""}`} challenge={challenge} byId={byId} manager={manager} busy={busy} command={command} />)}
        {!snapshot.challenges.some(c => isDefiligOpen(c.status)) ? <p className="text-sm text-[var(--theme-muted)]">Aktif teklif veya bekleyen maç yok.</p> : null}
      </CompetitionDialog> : null}
      {manager && settingsMode ? <p className="text-xs text-[var(--theme-muted)]">Kaynak: {snapshot.settings.source_tournament_name} · {entries.length} katılımcı/çift · Defilig sıralaması Lig’den bağımsız saklanır.</p> : null}
    </> : null}
  </section>;
}

function DefiligSettingsForm({ snapshot, busy, command }: { snapshot: DefiligSnapshot; busy: boolean; command: Command }) {
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    setSaved(await command("settings", { title: data.get("title"), enabled: data.get("enabled") === "on", max_rank_gap: Number(data.get("gap")), response_hours: Number(data.get("hours")), match_days: Number(data.get("days")) }));
  }
  return <form className={`${box} grid gap-4 sm:grid-cols-2`} onSubmit={submit} onChange={() => setSaved(false)}>
    <h3 className="font-bold sm:col-span-2">Defilig ayarları</h3>
    <label className="text-sm">Başlık<input className="input mt-1" name="title" defaultValue={snapshot.settings.title} required maxLength={80} /></label>
    <label className="text-sm">Teklif sınırı (X sıra)<input className="input mt-1" type="number" name="gap" defaultValue={snapshot.settings.max_rank_gap} min={1} max={100} required /></label>
    <label className="text-sm">Yanıt süresi (saat)<input className="input mt-1" type="number" name="hours" defaultValue={snapshot.settings.response_hours} min={1} max={720} required /></label>
    <label className="text-sm">Maç süresi (gün)<input className="input mt-1" type="number" name="days" defaultValue={snapshot.settings.match_days} min={1} max={90} required /></label>
    <label className="flex items-center gap-3 text-sm sm:col-span-2"><input type="checkbox" name="enabled" defaultChecked={snapshot.settings.enabled} className="size-5" />Oyuncu tekliflerini Mesajlar alanında aç</label>
    <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Turuncu Defilig butonu yalnızca adminlere görünür. Bu seçenek açılınca oyuncular Mesajlar → Defilig tekliflerim alanını kullanır. Süre değişiklikleri yeni tekliflere ve sonraki kabullere uygulanır.</p>
    <button type="submit" className={orangeButton} disabled={busy}>Ayarları kaydet</button>{saved ? <p role="status" className="self-center text-sm">Ayarlar kaydedildi.</p> : null}
  </form>;
}

function OfferForm({ entries, snapshot, manager, busy, command }: { entries: DefiligEntry[]; snapshot: DefiligSnapshot; manager: boolean; busy: boolean; command: Command }) {
  const [challengerId, setChallengerId] = useState(""); const [defenderId, setDefenderId] = useState("");
  const ownEntries = entries.filter(entry => manager || entry.is_mine);
  const challenger = ownEntries.find(entry => entry.id === challengerId) ?? ownEntries[0];
  const targets = defiligTargets(entries, challenger, snapshot.settings.max_rank_gap);
  const target = targets.find(entry => entry.id === defenderId) ?? targets[0];
  if (!ownEntries.length) return <p className={`${box} text-sm`}>Bu kategoride hesabınız eşleştirilmedi. Teklif verebilmek için adminin oyuncu hesabınızı eşleştirmesi gerekiyor.</p>;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!challenger || !target) return;
    const data = new FormData(event.currentTarget); const proposed = String(data.get("time") ?? "");
    await command("challenge", { challenger_id: challenger.id, defender_id: target.id, proposed_at: proposed ? new Date(proposed).toISOString() : null, venue: data.get("venue") });
  }
  const hasOpenMatch = [challenger, target].some(entry => entry && snapshot.challenges.some(c => isDefiligOpen(c.status) &&
    [c.challenger_id, c.defender_id].some(id => snapshot.ladders.flatMap(l => l.entries).find(e => e.id === id)?.player_ids.some(id => entry.player_ids.includes(id)))));
  return <form className={`${box} grid gap-4 sm:grid-cols-2`} onSubmit={submit}>
    <h3 className="font-bold sm:col-span-2">Maç teklifi gönder</h3>
    <label className="text-sm">Teklif veren<select className="input mt-1" value={challenger?.id ?? ""} onChange={e => { setChallengerId(e.target.value); setDefenderId(""); }}>{ownEntries.map(entry => <option key={entry.id} value={entry.id}>{entry.rank}. {entry.display_name}</option>)}</select></label>
    <label className="text-sm">Rakip<select className="input mt-1" value={target?.id ?? ""} onChange={e => setDefenderId(e.target.value)} disabled={!targets.length}>{!targets.length ? <option value="">Üst sırada uygun rakip yok</option> : targets.map(entry => <option key={entry.id} value={entry.id}>{entry.rank}. {entry.display_name}{!entry.can_receive ? " · Hesap eşleştirilmedi" : ""}</option>)}</select></label>
    <label className="text-sm">Önerilen tarih ve saat (isteğe bağlı)<input name="time" className="input mt-1" type="datetime-local" /></label>
    <label className="text-sm">Yer / kort önerisi (isteğe bağlı)<input name="venue" className="input mt-1" maxLength={120} placeholder="Örn. Çamlık, Kort A" /></label>
    <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Tarih ve yer bir öneridir. Kort için ayrıca rezervasyon yapın.{hasOpenMatch ? " Seçili oyunculardan birinin açık teklifi veya maçı var." : ""}</p>
    <button type="submit" className={orangeButton} disabled={busy || !target || hasOpenMatch || (!manager && !target.can_receive)}>Teklif gönder</button>
  </form>;
}

function ChallengeCard({ challenge: c, byId, manager, busy, command }: { challenge: DefiligChallenge; byId: Map<string, DefiligEntry>; manager: boolean; busy: boolean; command: Command }) {
  const a = byId.get(c.challenger_id); const b = byId.get(c.defender_id);
  const [winner, setWinner] = useState(c.winner_id ?? c.challenger_id); const [score, setScore] = useState(c.score ?? "");
  const [playedAt, setPlayedAt] = useState(() => {
    const date = new Date(c.played_at ?? new Date().toISOString());
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const action = (name: string) => void command(name, { challenge_id: c.id });
  const mayConfirm = manager || (a?.is_mine && c.reported_by_entry_id === b?.id) || (b?.is_mine && c.reported_by_entry_id === a?.id);
  const resultEntry = c.winner_id ? byId.get(c.winner_id) : null;
  return <article className={box}>
    <div className="flex flex-wrap justify-between gap-2"><h4 className="break-words font-bold">{a?.display_name} → {b?.display_name}</h4><span className="text-xs font-semibold text-[var(--theme-defilig-text)]">{defiligStatusLabels[c.status]}</span></div>
    <p className="mt-2 text-xs text-[var(--theme-muted)]">Teklif: {dateLabel(c.created_at)}{c.status === "pending" ? ` · Son yanıt: ${dateLabel(c.expires_at)}` : c.play_by ? ` · Maç son tarihi: ${dateLabel(c.play_by)}` : ""}</p>
    {c.proposed_at || c.venue ? <p className="mt-2 text-sm">Öneri: {c.proposed_at ? dateLabel(c.proposed_at) : "Tarih belirtilmedi"}{c.venue ? ` · ${c.venue}` : ""}</p> : null}
    {resultEntry ? <p className="mt-2 text-sm">Kazanan: <strong>{resultEntry.display_name}</strong> · {c.score}{c.status === "completed" && c.winner_id === c.challenger_id && (c.challenger_rank_before ?? 0) > (c.defender_rank_before ?? 0) ? ` · ${c.challenger_rank_before}. sıradan ${c.defender_rank_before}. sıraya çıktı.` : ""}</p> : null}
    <div className="mt-3 flex flex-wrap gap-2">
      {c.status === "pending" && (manager || b?.is_mine) ? <><button type="button" className={orangeButton} disabled={busy} onClick={() => action("accept")}>Kabul et</button><button type="button" className="secondary-button" disabled={busy} onClick={() => action("decline")}>Reddet</button></> : null}
      {isDefiligOpen(c.status) && (manager || (c.status === "pending" && a?.is_mine)) ? <button type="button" className="secondary-button" disabled={busy} onClick={() => action("cancel")}>İptal et</button> : null}
      {c.status === "reported" && mayConfirm ? <><button type="button" className={orangeButton} disabled={busy} onClick={() => action("confirm")}>Sonucu onayla</button><button type="button" className="secondary-button" disabled={busy} onClick={() => action("dispute")}>İtiraz et</button></> : null}
    </div>
    {(c.status === "accepted" || (manager && ["reported", "disputed"].includes(c.status))) && (manager || a?.is_mine || b?.is_mine) ? <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); void command("report", { challenge_id: c.id, winner_id: winner, score, played_at: new Date(playedAt).toISOString() }); }}>
      <label className="text-sm">Kazanan<select className="input mt-1" value={winner} onChange={event => setWinner(event.target.value)}>{[a, b].map(entry => entry ? <option key={entry.id} value={entry.id}>{entry.display_name}</option> : null)}</select></label>
      <label className="text-sm">Skor<input className="input mt-1" required maxLength={120} value={score} placeholder="6-4 6-3" onChange={event => setScore(event.target.value)} /></label>
      <label className="min-w-0 text-sm">Oynandığı tarih ve saat<input type="datetime-local" required className="input mt-1" value={playedAt} onChange={event => setPlayedAt(event.target.value)} /></label>
      <button type="submit" className={`${orangeButton} self-end`} disabled={busy}>{manager ? "Sonucu kesinleştir" : "Sonucu bildir"}</button>
    </form> : null}
  </article>;
}
