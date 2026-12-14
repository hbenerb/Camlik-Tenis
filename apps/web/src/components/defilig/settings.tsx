"use client";

import { useState, type FormEvent } from "react";
import type { DefiligCommand, DefiligSettings } from "@/lib/defilig";
import { defiligBox, defiligButton } from "./styles";

export function DefiligSettingsForm({ settings: s, busy, command }: { settings: DefiligSettings; busy: boolean; command: DefiligCommand }) {
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget);
    setSaved(await command("settings", { title: f.get("title"), enabled: f.has("enabled"), max_rank_gap: Number(f.get("gap")), response_hours: Number(f.get("hours")), match_days: Number(f.get("days")), cooldown_days: Number(f.get("cooldown")), allow_doubles: f.has("doubles"), allow_join_requests: f.has("joins"), rules_text: f.get("rules"), scoring_rules: { best_of_sets: Number(f.get("sets")), set_games_to_win: Number(f.get("games")), set_tiebreak_points: Number(f.get("tiebreak")), deciding_set_type: f.get("deciding"), deciding_match_tiebreak_points: Number(f.get("matchtb")) } }));
  }
  return <details className={defiligBox} open><summary className="cursor-pointer font-bold">Defilig ve tenis kuralları</summary><form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={submit} onChange={() => setSaved(false)}>
    <label className="text-sm">Başlık<input name="title" className="input mt-1" defaultValue={s.title} required maxLength={80} /></label>
    <label className="text-sm">Teklif sınırı (üst sıra)<input name="gap" className="input mt-1" type="number" min={1} max={100} defaultValue={s.max_rank_gap} required /></label>
    <label className="text-sm">Teklife yanıt süresi (saat)<input name="hours" className="input mt-1" type="number" min={1} max={720} defaultValue={s.response_hours} required /></label>
    <label className="text-sm">Kabulden sonra maç süresi (gün)<input name="days" className="input mt-1" type="number" min={1} max={90} defaultValue={s.match_days} required /></label>
    <label className="text-sm">Aynı rakiple rövanş bekleme süresi (gün)<input name="cooldown" className="input mt-1" type="number" min={0} max={90} defaultValue={s.cooldown_days} required /></label>
    <label className="text-sm">Maç formatı<select name="sets" className="input mt-1" defaultValue={s.scoring_rules.best_of_sets}><option value={1}>Tek set</option><option value={3}>3 set üzerinden (2 set kazanan)</option></select></label>
    <label className="text-sm">Seti kazanma oyun sayısı<select name="games" className="input mt-1" defaultValue={s.scoring_rules.set_games_to_win}><option value={6}>6 oyun</option><option value={4}>4 oyun (kısa set)</option></select></label>
    <label className="text-sm">Set tie-break hedefi<input name="tiebreak" type="number" className="input mt-1" min={5} max={15} defaultValue={s.scoring_rules.set_tiebreak_points} required /></label>
    <label className="text-sm">Karar seti<select name="deciding" className="input mt-1" defaultValue={s.scoring_rules.deciding_set_type}><option value="regular">Normal set</option><option value="match_tiebreak">Maç tie-breaki</option></select></label>
    <label className="text-sm">Maç tie-break hedefi<input name="matchtb" type="number" className="input mt-1" min={7} max={21} defaultValue={s.scoring_rules.deciding_match_tiebreak_points} required /></label>
    <label className="flex items-center gap-3 text-sm"><input name="enabled" type="checkbox" defaultChecked={s.enabled} className="size-5" /> Oyuncu teklifleri açık</label>
    <label className="flex items-center gap-3 text-sm"><input name="joins" type="checkbox" defaultChecked={s.allow_join_requests} className="size-5" /> Katılım / hesap eşleştirme başvuruları açık</label>
    <label className="flex items-center gap-3 text-sm sm:col-span-2"><input name="doubles" type="checkbox" defaultChecked={s.allow_doubles} className="size-5" /> Çiftler kategorilerinde teklif verilebilir</label>
    <label className="text-sm sm:col-span-2">Kulüp Defilig kuralları<textarea name="rules" className="input mt-1 min-h-28" defaultValue={s.rules_text} maxLength={4000} /></label>
    <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Maç formatı yeni tekliflere uygulanır; açık maçlar teklif anındaki formatla tamamlanır. Aynı oyuncunun çiftleri dahil bir açık maçı olabilir. Alt sıradaki kazanan rakibinin sırasına girer; aradakiler birer sıra kayar. Hükmen sonuç ve terk gerekçeli kaydedilir, onaysız sıralama değiştirilmez.</p>
    <button className={defiligButton} type="submit" disabled={busy}>Ayarları kaydet</button>{saved ? <p role="status" className="self-center text-sm">Ayarlar kaydedildi.</p> : null}
  </form></details>;
}
