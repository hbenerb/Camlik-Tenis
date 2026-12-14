"use client";

import { useState } from "react";
import { defiligTargets, isDefiligOpen, type DefiligCommand, type DefiligEntry, type DefiligSnapshot } from "@/lib/defilig";
import { DefiligMatchCard } from "./match-card";
import { defiligBox, defiligButton } from "./styles";

export function DefiligOffers({ snapshot: s, manager, busy, command, initialCategory }: { snapshot: DefiligSnapshot; manager: boolean; busy: boolean; command: DefiligCommand; initialCategory: string }) {
  const [category, setCategory] = useState(initialCategory), [scope, setScope] = useState("active");
  const available = s.ladders.filter(l => l.enabled && (l.kind === "singles" || s.settings.allow_doubles));
  const ladder = available.find(l => l.id === category) ?? available[0];
  const entries = new Map([...s.ladders.flatMap(l => l.entries), ...s.inactive_entries].map(e => [e.id, e]));
  const challenges = s.challenges.filter(c => (manager || entries.get(c.challenger_id)?.is_mine || entries.get(c.defender_id)?.is_mine) && (scope === "all" || isDefiligOpen(c.status)));
  return <div className="space-y-4">
    {ladder ? <label className="block text-sm">Teklif kategorisi<select className="input mt-1" value={ladder?.id ?? ""} onChange={e => setCategory(e.target.value)}>{available.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label> : <p className={defiligBox}>Yeni tekliflere açık kategori yok.</p>}
    {ladder ? <DefiligOfferForm key={ladder.id} entries={ladder.entries} snapshot={s} manager={manager} busy={busy} command={command} /> : null}
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-bold">Teklifler ve maç yönetimi</h4><select aria-label="Teklif durumu filtresi" className="input !w-auto !min-h-10" value={scope} onChange={e => setScope(e.target.value)}><option value="active">Aktif teklifler / maçlar</option><option value="all">Tüm teklifler ve geçmiş</option></select></div>
    {challenges.map(c => <DefiligMatchCard key={`${c.id}:${c.status}:${c.score}`} challenge={c} entries={entries} manager={manager} busy={busy} command={command} />)}
    {!challenges.length ? <p className="text-sm text-[var(--theme-muted)]">Bu seçimde teklif veya maç yok.</p> : null}
  </div>;
}

function DefiligOfferForm({ entries, snapshot: s, manager, busy, command }: { entries: DefiligEntry[]; snapshot: DefiligSnapshot; manager: boolean; busy: boolean; command: DefiligCommand }) {
  const [challengerId, setChallengerId] = useState(""); const [defenderId, setDefenderId] = useState("");
  const mine = entries.filter(e => manager || e.is_mine);
  const challenger = mine.find(e => e.id === challengerId) ?? mine[0];
  const allEntries = s.ladders.flatMap(l => l.entries);
  const occupied = (entry: DefiligEntry) => s.challenges.some(c => isDefiligOpen(c.status) && [c.challenger_id, c.defender_id].some(id => allEntries.find(e => e.id === id)?.player_ids.some(id => entry.player_ids.includes(id))));
  const targets = defiligTargets(entries, challenger, s.settings.max_rank_gap).filter(e => !occupied(e));
  const target = targets.find(e => e.id === defenderId) ?? targets[0];
  if (!mine.length) return <p className={`${defiligBox} text-sm`}>Bu kategoride hesabınız eşleştirilmedi.</p>;
  return <form className={`${defiligBox} grid gap-4 sm:grid-cols-2`} onSubmit={async e => { e.preventDefault(); if (!challenger || !target) return; const form = e.currentTarget, f = new FormData(form); const time = String(f.get("time") ?? ""); if (await command("challenge", { challenger_id: challenger.id, defender_id: target.id, proposed_at: time ? new Date(time).toISOString() : null, venue: f.get("venue"), offer_message: f.get("message") })) form.reset(); }}>
    <h4 className="font-bold sm:col-span-2">Yeni maç teklifi</h4>{!s.settings.enabled && !manager ? <p className="text-sm sm:col-span-2">Yeni teklifler kapalı; mevcut maçlarınızı aşağıdan yönetebilirsiniz.</p> : null}
    <label className="text-sm">Teklif veren<select className="input mt-1" value={challenger?.id ?? ""} onChange={e => { setChallengerId(e.target.value); setDefenderId(""); }}>{mine.map(entry => <option key={entry.id} value={entry.id}>{entry.rank}. {entry.display_name}{entry.unavailable ? " · İzinli" : ""}</option>)}</select></label>
    <label className="text-sm">Rakip<select className="input mt-1" value={target?.id ?? ""} onChange={e => setDefenderId(e.target.value)} disabled={!targets.length}>{!targets.length ? <option value="">Uygun üst rakip yok</option> : targets.map(entry => <option key={entry.id} value={entry.id}>{entry.rank}. {entry.display_name}{!entry.can_receive ? " · Hesabı eşleştirilmemiş" : ""}</option>)}</select></label>
    <label className="min-w-0 text-sm">Tarih ve saat önerisi (isteğe bağlı)<input name="time" className="input mt-1" type="datetime-local" /></label>
    <label className="text-sm">Kort / yer önerisi<input name="venue" className="input mt-1" maxLength={120} placeholder="Örn. Çamlık Kort A" /></label>
    <label className="text-sm sm:col-span-2">Teklif mesajı<textarea name="message" className="input mt-1" maxLength={500} placeholder="Hangi gün ve saatler size uygun?" /></label>
    <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Rakip uygulama içi bildirim alır; kabul veya ret verebilir. Tarih/kort önerisi rezervasyon oluşturmaz. {s.settings.response_hours} saatte yanıt, kabulden sonra {s.settings.match_days} günde maç beklenir. Aynı rakiple rövanş aralığı {s.settings.cooldown_days} gündür.</p>
    {challenger && occupied(challenger) ? <p className="text-sm text-[var(--theme-warning-text)] sm:col-span-2">Oyuncunun başka açık teklifi veya maçı var.</p> : null}
    <button className={defiligButton} type="submit" disabled={busy || !manager && !s.settings.enabled || !target || !challenger || challenger.unavailable || occupied(challenger) || !manager && !target.can_receive}>Teklif gönder</button>
  </form>;
}
