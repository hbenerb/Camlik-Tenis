"use client";

import { useState, type FormEvent } from "react";
import { Settings } from "lucide-react";
import type { DefiligCommand, DefiligSettings, DefiligSnapshot } from "@/lib/defilig";
import { DefiligFoldout } from "./foldout";
import { defiligButton } from "./styles";

export function DefiligSettingsForm({ settings: s, ladders, busy, command, onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void; settings: DefiligSettings; ladders: DefiligSnapshot["ladders"]; busy: boolean; command: DefiligCommand }) {
  const [selected, setSelected] = useState(() => ladders.filter(ladder => ladder.enabled).map(ladder => ladder.id));
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget);
    if (!selected.length) return;
    const success = await command("settings", { enabled_ladder_ids: selected, join_deadline: f.get("joinDeadline"), title: f.get("title"), allow_offers: f.has("offers"), max_rank_gap: Number(f.get("gap")), response_hours: Number(f.get("hours")), match_days: Number(f.get("days")), cooldown_days: Number(f.get("cooldown")), allow_doubles: f.has("doubles"), allow_join_requests: f.has("joins"), rules_text: f.get("rules"), scoring_rules: { best_of_sets: Number(f.get("sets")), set_games_to_win: Number(f.get("games")), set_tiebreak_points: Number(f.get("tiebreak")), deciding_set_type: f.get("deciding"), deciding_match_tiebreak_points: Number(f.get("matchtb")) } });
    setSaved(success);
    if (success) onDirtyChange?.(false);
  }
  return <DefiligFoldout title="Ayarlar" icon={Settings}>
    <form className="grid gap-4 p-3 sm:grid-cols-2 sm:p-4 [&>label]:min-w-0" onSubmit={submit} onChange={() => { setSaved(false); onDirtyChange?.(true); }}>
      <fieldset className="min-w-0 sm:col-span-2">
        <legend className="text-sm font-bold">Lig kategorileri</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ladders.map(ladder => (
            <label key={ladder.id} className="flex min-h-11 items-center gap-2 rounded-md border border-[var(--theme-border)] px-2 py-1 text-sm has-checked:border-[#2563eb] has-checked:bg-[#2563eb]/10">
              <input type="checkbox" name="ladders" value={ladder.id} checked={selected.includes(ladder.id)}
                className="size-5 shrink-0 accent-[#2563eb]"
                onChange={e => setSelected(e.target.checked ? [...selected, ladder.id] : selected.filter(id => id !== ladder.id))} />
              {ladder.name}
            </label>
          ))}
        </div>
        {!selected.length ? <p role="alert" className="mt-2 text-sm text-[var(--theme-warning-text)]">En az bir kategori seçin.</p> : null}
        <p className="mt-2 text-xs text-[var(--theme-muted)]">Seçilmeyen kategoriler sıralamada görünmez. Yeni katılım ve teklifler kapanır. Mevcut oyuncular ve maçlar korunur.</p>
      </fieldset>
      <label className="text-sm">Başlık<input name="title" className="input mt-1" defaultValue={s.title} required maxLength={80} /></label>
      <label className="min-w-0 text-sm">Son katılım tarihi
        <input type="date" name="joinDeadline" className="input mt-1" defaultValue={s.join_deadline} required />
        <span className="mt-1 block text-xs text-[var(--theme-muted)]">Türkiye saatiyle seçilen günün sonuna kadar.</span>
      </label>
      <label className="text-sm">Teklif sınırı (üst sıra)<input name="gap" className="input mt-1" type="number" min={1} max={100} defaultValue={s.max_rank_gap} required /></label>
      <label className="text-sm">Teklife yanıt süresi (saat)<input name="hours" className="input mt-1" type="number" min={1} max={720} defaultValue={s.response_hours} required /></label>
      <label className="text-sm">Kabulden sonra maç süresi (gün)<input name="days" className="input mt-1" type="number" min={1} max={90} defaultValue={s.match_days} required /></label>
      <label className="text-sm">Aynı rakiple rövanş bekleme süresi (gün)<input name="cooldown" className="input mt-1" type="number" min={0} max={90} defaultValue={s.cooldown_days} required /></label>
      <label className="text-sm">Maç formatı<select name="sets" className="input mt-1" defaultValue={s.scoring_rules.best_of_sets}><option value={1}>Tek set</option><option value={3}>3 set üzerinden (2 set kazanan)</option></select></label>
      <label className="text-sm">Seti kazanma oyun sayısı<select name="games" className="input mt-1" defaultValue={s.scoring_rules.set_games_to_win}><option value={6}>6 oyun</option><option value={4}>4 oyun (kısa set)</option></select></label>
      <label className="text-sm">Set tie-break hedefi<input name="tiebreak" type="number" className="input mt-1" min={5} max={15} defaultValue={s.scoring_rules.set_tiebreak_points} required /></label>
      <label className="text-sm">Karar seti<select name="deciding" className="input mt-1" defaultValue={s.scoring_rules.deciding_set_type}><option value="regular">Normal set</option><option value="match_tiebreak">Maç tie-breaki</option></select></label>
      <label className="text-sm">Maç tie-break hedefi<input name="matchtb" type="number" className="input mt-1" min={7} max={21} defaultValue={s.scoring_rules.deciding_match_tiebreak_points} required /></label>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input name="offers" type="checkbox" defaultChecked={s.enabled} className="size-5 shrink-0 accent-[#2563eb]" /> Oyuncular maç teklifi gönderebilir</label>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input name="joins" type="checkbox" defaultChecked={s.allow_join_requests} className="size-5 shrink-0 accent-[#2563eb]" /> Katılım / hesap eşleştirme başvuruları açık</label>
      <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2"><input name="doubles" type="checkbox" defaultChecked={s.allow_doubles} className="size-5 shrink-0 accent-[#2563eb]" /> Çiftler kategorilerinde teklif verilebilir</label>
      <label className="text-sm sm:col-span-2">Kulüp Defilig kuralları<textarea name="rules" className="input mt-1 min-h-28" defaultValue={s.rules_text} maxLength={4000} /></label>
      <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Maç formatı yeni tekliflere uygulanır; açık maçlar teklif anındaki formatla tamamlanır. Aynı oyuncunun çiftleri dahil bir açık maçı olabilir. Alt sıradaki kazanan rakibinin sırasına girer; aradakiler birer sıra kayar. Hükmen sonuç ve terk gerekçeli kaydedilir, onaysız sıralama değiştirilmez.</p>
      <button className={defiligButton} type="submit" disabled={busy || !selected.length}>Ayarları kaydet</button>{saved ? <p role="status" className="self-center text-sm">Ayarlar kaydedildi.</p> : null}
    </form>
  </DefiligFoldout>;
}
