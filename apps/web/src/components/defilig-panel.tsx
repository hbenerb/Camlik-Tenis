"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Info, Plus, Settings } from "lucide-react";
import { DEFILIG_COLOR, defiligDateLabel, defiligDeadlineLabel, type DefiligSnapshot } from "@/lib/defilig";
import { useDefilig } from "@/lib/defilig/use-defilig";
import { CompetitionDialog, CompetitionTabs } from "@/components/competition-ui";
import { CompetitionCategoryTabs } from "@/components/competition-category-tabs";
import { CompetitionMatchHistory } from "@/components/competition-match-history";
import { DefiligSettingsForm } from "@/components/defilig/settings";
import { DefiligParticipants } from "@/components/defilig/participants";
import { DefiligMembership } from "@/components/defilig/membership";
import { DefiligOffers } from "@/components/defilig/offers";
import { defiligBox, defiligButton } from "@/components/defilig/styles";
import type { Profile } from "@/lib/types";

export function DefiligPanel({ userId, admin = false, settingsMode = false, members = [], onBack }: { userId: string; admin?: boolean; settingsMode?: boolean; members?: Profile[]; onBack?: () => void }) {
  const { snapshot: s, error, notice, loaded, busy, command } = useDefilig(userId);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"standings" | "matches">("standings");
  const [infoOpen, setInfoOpen] = useState(false), [offerOpen, setOfferOpen] = useState(false);
  const [managing, setManaging] = useState(settingsMode);
  const manager = admin && Boolean(s?.is_admin);
  const activeLadders = s?.ladders.filter(item => item.enabled) ?? [];
  const ladder = activeLadders.find(item => item.id === category) ?? activeLadders[0];
  function selectCategory(id: string) {
    setCategory(id);
    setSearch("");
  }
  const completed = useMemo(() => s?.challenges.filter(c => c.status === "completed").map(c => ({ id: c.id, categoryId: c.ladder_id, categoryName: s.ladders.find(l => l.id === c.ladder_id)?.name ?? "Defilig", player1: c.challenger_name, player2: c.defender_name, winner: c.winner_id === c.challenger_id ? c.challenger_name : c.defender_name, score: c.score ?? "", playedAt: c.played_at ?? c.completed_at, dateLabel: c.played_at ? undefined : "Sonuç tarihi", venue: c.venue })) ?? [], [s]);
  if (!admin && !s && !error) return null;
  const notices = <>{error ? <p role="alert" className="rounded-md bg-[var(--theme-warning-bg)] p-3 text-sm text-[var(--theme-warning-text)]">{error}</p> : null}{notice ? <p role="status" className="rounded-md bg-[var(--theme-success-bg)] p-3 text-sm text-[var(--theme-success-text)]">{notice}</p> : null}</>;
  return <section aria-label={settingsMode ? "Defilig yönetimi" : "Defilig"} className="min-w-0 space-y-4">
    <div className="flex items-center gap-2 sm:gap-3">
      {onBack ? <button type="button" className="secondary-button gap-2" onClick={onBack}><ArrowLeft size={16} /> Geri</button> : null}
      <h2 className="min-w-0 truncate text-xl font-bold">{s?.settings.title ?? "Defilig"}</h2>
      {manager ? <span className="shrink-0 text-xs text-[var(--theme-muted)]">Admin</span> : null}
      <button type="button" aria-label="Defilig hakkında" disabled={!s} onClick={() => setInfoOpen(true)} className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--theme-muted)] hover:bg-[var(--theme-muted-surface)]"><Info aria-hidden="true" size={22} /></button>
    </div>
    {notices}
    {!loaded ? <p role="status">Defilig yükleniyor…</p> : null}
    {loaded && !s && admin ? <p className={defiligBox}>Bu hesap için Defilig yönetimi bulunmuyor.</p> : null}
    {s ? <>
      {!settingsMode ? (
        <div className={`grid gap-2 ${manager && !managing ? "grid-cols-2" : "grid-cols-1"}`}>
          {!managing ? <button type="button" className={defiligButton} onClick={() => setOfferOpen(true)}><Plus size={18} /> Maç Teklifi</button> : null}
          {manager ? <button type="button" className="secondary-button gap-2" aria-pressed={managing} onClick={() => { setOfferOpen(false); setManaging(current => !current); }}><Settings size={17} /> {managing ? "Yönetimi kapat" : "Düzenle / Yönet"}</button> : null}
        </div>
      ) : null}
      {manager && managing ? <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center text-sm"><div className={defiligBox}><strong className="block text-lg">{activeLadders.reduce((sum, l) => sum + l.entries.length, 0)}</strong>Katılımcı / çift</div><div className={defiligBox}><strong className="block text-lg">{s.challenges.filter(c => ["pending", "accepted", "reported", "disputed"].includes(c.status)).length}</strong>Açık maç / teklif</div><div className={defiligBox}><strong className="block text-lg">{s.join_requests.filter(r => r.status === "pending").length}</strong>Başvuru</div></div>
        <DefiligSettingsForm key={JSON.stringify([s.settings.title,s.settings.enabled,s.settings.join_deadline,activeLadders.map(l => l.id),s.settings.max_rank_gap,s.settings.response_hours,s.settings.match_days,s.settings.cooldown_days,s.settings.allow_doubles,s.settings.allow_join_requests,s.settings.rules_text,s.settings.scoring_rules])} settings={s.settings} ladders={s.ladders} busy={busy} command={command} />
        <DefiligParticipants snapshot={s} members={members} busy={busy} command={command} />
      </div> : null}
      <CompetitionTabs value={tab} onChange={setTab} color={DEFILIG_COLOR} />
      {tab === "standings" ? <>
        <div className={defiligBox}>
          <div className={managing ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
            {managing ? (
              <label className="text-sm font-semibold">Kategori
                <select className="input mt-1" value={ladder?.id ?? ""} onChange={e => selectCategory(e.target.value)}>
                  {activeLadders.map(l => <option key={l.id} value={l.id}>{l.name} ({l.entries.length})</option>)}
                </select>
              </label>
            ) : (
              <CompetitionCategoryTabs
                categories={activeLadders.map(l => ({ id: l.id, name: l.name, count: l.entries.length }))}
                value={ladder?.id ?? ""}
                onChange={selectCategory}
                color={DEFILIG_COLOR}
              />
            )}
            <label className="text-sm font-semibold">Oyuncu ara<input type="search" className="input mt-1" value={search} onChange={e => setSearch(e.target.value)} placeholder="İsim veya çift" /></label>
          </div>
          <ol className="mt-4 divide-y divide-[var(--theme-border)]">{ladder?.entries.filter(e => e.display_name.toLocaleLowerCase("tr-TR").includes(search.toLocaleLowerCase("tr-TR").trim())).map(entry => {
            const index = ladder.entries.findIndex(e => e.id === entry.id);
            return <li key={entry.id} className="flex min-w-0 items-center gap-3 py-3 text-sm"><span className="w-7 shrink-0 text-right font-bold text-[var(--theme-defilig-text)]">{entry.rank}.</span><span className="min-w-0 flex-1 break-words">{entry.display_name}{entry.is_mine ? <strong className="ml-2 text-xs">Siz</strong> : null}{entry.unavailable ? <span className="mt-1 block text-xs text-[var(--theme-defilig-text)]">İzinli / müsait değil</span> : manager && !entry.can_receive ? <span className="mt-1 block text-xs text-[var(--theme-muted)]">Uygulama hesabı eşleştirilmemiş</span> : null}</span>
              {manager && managing ? <div className="flex shrink-0 gap-1">{([-1, 1] as const).map(direction => <button type="button" key={direction} aria-label={`${entry.display_name} ${direction < 0 ? "yukarı" : "aşağı"} taşı`} className="secondary-button !min-h-9 !px-2" disabled={busy || index + direction < 0 || index + direction >= ladder.entries.length} onClick={() => { const ids = ladder.entries.map(e => e.id); [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]]; void command("reorder", { ladder_id: ladder.id, entry_ids: ids }); }}>{direction < 0 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}</button>)}</div> : null}
            </li>;
          })}</ol>
        </div>
        {ladder ? <DefiligMembership key={ladder.id} snapshot={s} ladderId={ladder.id} userId={userId} members={members} manager={manager && managing} busy={busy} command={command} /> : null}
      </> : <CompetitionMatchHistory matches={completed} categories={s.ladders.filter(l => l.enabled || completed.some(match => match.categoryId === l.id))} color={DEFILIG_COLOR} />}
      {manager && managing ? <DefiligActivity snapshot={s} members={members} /> : null}
      {infoOpen ? <CompetitionDialog title="Defilig hakkında" onClose={() => setInfoOpen(false)}><DefiligRules snapshot={s} /></CompetitionDialog> : null}
      {offerOpen && !managing && !settingsMode ? <CompetitionDialog title="Maç Teklifi" onClose={() => setOfferOpen(false)} busy={busy}>{notices}<DefiligOffers snapshot={s} manager={manager} busy={busy} command={command} initialCategory={ladder?.id ?? ""} /></CompetitionDialog> : null}
    </> : null}
  </section>;
}

function DefiligRules({ snapshot: { settings: s } }: { snapshot: DefiligSnapshot }) {
  return <div className="space-y-3 text-sm leading-6">{s.allow_join_requests ? <p>Son katılım tarihi <strong>{defiligDeadlineLabel(s.join_deadline)}</strong> (Türkiye saatiyle gün sonu).</p> : null}<p>Kendi kategorinizde en fazla <strong>{s.max_rank_gap} sıra</strong> üstünüzdeki rakibe teklif verebilirsiniz. Alt sıradaki kazanırsa rakibinin sırasına girer, aradakiler birer sıra aşağı kayar. Üstteki kazanırsa sıralama korunur.</p><p>Yanıt: {s.response_hours} saat · Maç: kabulden sonra {s.match_days} gün · Rövanş aralığı: {s.cooldown_days} gün. Aynı oyuncunun çiftleri dahil bir açık maçı olabilir. İzinli oyunculara teklif verilmez.</p><p>Format: {s.scoring_rules.best_of_sets === 1 ? "Tek set" : "2 set kazanan"}, setler {s.scoring_rules.set_games_to_win} oyun. Set tie-breaki {s.scoring_rules.set_tiebreak_points} puan; {s.scoring_rules.deciding_set_type === "match_tiebreak" ? `karar seti ${s.scoring_rules.deciding_match_tiebreak_points} puanlık maç tie-breaki` : "karar seti normal set"}.</p><p>Sonucu iki taraftan biri bildirir, rakip taraf onaylar. Çift partneri kendi tarafının sonucunu onaylayamaz. İtirazları yönetici çözer. Hükmen ve terk sonuçlarında gerekçe zorunludur. Süre dolması otomatik mağlubiyet yaratmaz; yönetici gerekçeli karar verir.</p><p>Tarih/kort planını rakibinizle uygulama içinden kararlaştırın; kortu takvimden ayrıca rezerve edin.</p>{s.rules_text ? <p className="whitespace-pre-wrap">{s.rules_text}</p> : null}{!s.enabled ? <p className="font-bold text-[var(--theme-defilig-text)]">Defilig şu anda yalnızca yöneticilere açık.</p> : null}</div>;
}
function DefiligActivity({ snapshot: s, members }: { snapshot: DefiligSnapshot; members: Profile[] }) {
  const labels: Record<string, string> = { settings: "Ayarlar güncellendi", save_player: "Oyuncu / hesap düzenlendi", save_entry: "Katılımcı / çift düzenlendi", archive_entry: "Katılımcı pasife alındı", restore_entry: "Katılımcı geri alındı", reorder: "Sıralama düzenlendi", report: "Sonuç bildirildi", confirm: "Sonuç onaylandı", dispute: "Sonuca itiraz edildi", undo_result: "Sonuç geri alındı", extend: "Süre değiştirildi", challenge: "Maç teklifi gönderildi", accept: "Teklif kabul edildi", decline: "Teklif reddedildi", cancel: "Maç / teklif iptal edildi", message: "Maç mesajı gönderildi", request_join: "Katılım başvurusu", review_join: "Katılım başvurusu sonuçlandırıldı", absence: "İzin tarihleri değiştirildi", schedule: "Maç planı önerildi", confirm_schedule: "Maç planı onaylandı", link: "Hesap eşleştirildi" };
  return <details className={defiligBox}><summary className="cursor-pointer font-bold">Son yönetim ve maç işlemleri</summary><ul className="mt-3 max-h-80 divide-y divide-[var(--theme-border)] overflow-y-auto">{s.events.map(e => <li key={e.id} className="py-3 text-sm"><strong>{labels[e.action] ?? "Defilig işlemi"}</strong><p className="mt-1 text-xs text-[var(--theme-muted)]">{members.find(m => m.id === e.actor_id)?.full_name ?? "Oyuncu / yönetici"} · {defiligDateLabel(e.created_at)}</p>{typeof e.payload.reason === "string" ? <p className="mt-1 text-xs">{e.payload.reason}</p> : null}</li>)}</ul>{!s.events.length ? <p className="mt-3 text-sm text-[var(--theme-muted)]">Henüz kayıtlı işlem yok.</p> : null}</details>;
}
