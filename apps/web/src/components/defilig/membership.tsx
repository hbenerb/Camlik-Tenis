"use client";

import { useEffect, useState } from "react";
import { defiligDeadlineLabel, type DefiligCommand, type DefiligSnapshot } from "@/lib/defilig";
import type { Profile } from "@/lib/types";
import { competitionDateKey } from "@/lib/competition-matches";
import { defiligBox, defiligButton } from "./styles";

function useIstanbulDate() {
  const [today, setToday] = useState(() => competitionDateKey(new Date().toISOString()));
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = new Date();
      const date = competitionDateKey(now.toISOString());
      setToday(date);
      const midnight = Date.parse(`${date}T00:00:00+03:00`) + 86_400_000;
      timer = window.setTimeout(refresh, midnight - now.getTime());
    }
    window.addEventListener("focus", refresh);
    refresh();
    return () => {
      window.removeEventListener("focus", refresh);
      window.clearTimeout(timer);
    };
  }, []);
  return today;
}

export function DefiligMembership({ snapshot: s, ladderId, userId, members, manager, busy, command }: { snapshot: DefiligSnapshot; ladderId: string; userId: string; members: Profile[]; manager: boolean; busy: boolean; command: DefiligCommand }) {
  const ladder = s.ladders.find(l => l.id === ladderId);
  const [playerId, setPlayerId] = useState("");
  const ownPlayers = s.players.filter(p => manager || p.is_mine);
  const player = ownPlayers.find(p => p.id === playerId) ?? ownPlayers[0];
  const absence = s.absences.find(a => a.player_id === player?.id);
  const today = useIstanbulDate();
  const hasEntry = ladder?.entries.some(e => e.is_mine);
  const pending = s.join_requests.find(r => r.user_id === userId && r.ladder_id === ladderId && r.status === "pending");
  return <div className="space-y-3">
    {!manager && pending ? <p className={`${defiligBox} text-sm`}>Bu kategoride başvurunuz yönetici onayını bekliyor.</p> : null}
    {!manager && !pending && !hasEntry && ladder?.enabled && (s.is_admin || s.settings.enabled) && s.settings.allow_join_requests && today <= s.settings.join_deadline ? (
      <details className={defiligBox}>
      <summary className="cursor-pointer font-bold">Defilig’e katıl / hesabımı eşleştir
        <span className="mt-1 block text-xs font-medium text-[var(--theme-muted)]">Son katılım {defiligDeadlineLabel(s.settings.join_deadline)} gün sonunda (TSİ)</span>
      </summary>
      <p className="mt-3 text-sm text-[var(--theme-muted)]">{ladder?.name} kategorisi için başvurun. Listede adınız varsa seçin; yönetici onayından sonra kendi adınıza teklif verebilirsiniz.</p>
      <form className="mt-4 grid gap-3" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void command("request_join", { ladder_id: ladderId, player_id: f.get("player") || null, partner_user_id: f.get("partner") || null }); }}>
        <label className="text-sm">Listedeki oyuncu<select className="input mt-1" name="player"><option value="">Listede yokum, yeni katılımcıyım</option>{s.players.filter(p => ladder?.entries.some(e => e.player_ids.includes(p.id))).map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
        {ladder?.kind === "doubles" ? <label className="text-sm">Yeni çift için partner (listede adınız varsa boş bırakın)<select className="input mt-1" name="partner"><option value="">Partner seçin</option>{members.filter(m => m.id !== userId).map(m => <option key={m.id} value={m.id}>{m.full_name ?? m.email}</option>)}</select></label> : null}
        <button type="submit" className={defiligButton} disabled={busy}>Başvuru gönder</button>
      </form>
      </details>
    ) : null}
    {ownPlayers.length ? <details className={defiligBox}><summary className="cursor-pointer font-bold">{manager ? "Oyuncu izin tarihleri" : "İzinli / müsait değilim"}</summary>
      <label className="mt-3 block text-sm">Oyuncu<select className="input mt-1" value={player?.id ?? ""} onChange={e => setPlayerId(e.target.value)}>{ownPlayers.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
      <form key={`${player?.id}:${absence?.starts_on}:${absence?.ends_on}`} className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void command("absence", { player_id: player?.id, starts_on: f.get("from"), ends_on: f.get("to") }); }}>
        <label className="min-w-0 text-sm">İzin başlangıcı<input type="date" name="from" required className="input mt-1" defaultValue={absence?.starts_on ?? competitionDateKey(new Date().toISOString())} /></label>
        <label className="min-w-0 text-sm">İzin bitişi<input type="date" name="to" required className="input mt-1" defaultValue={absence?.ends_on ?? ""} /></label>
        <button className={defiligButton} type="submit" disabled={busy}>İzin tarihlerini kaydet</button>{absence ? <button className="secondary-button" type="button" disabled={busy} onClick={() => void command("absence", { player_id: player?.id, ends_on: null })}>İzni kaldır</button> : null}
      </form><p className="mt-3 text-xs text-[var(--theme-muted)]">İzin en fazla 90 gün olabilir. İzinli oyuncuya ve çiftlerine yeni teklif verilemez; açık maç önce sonuçlandırılmalı veya yönetici tarafından kapatılmalıdır.</p>
    </details> : null}
  </div>;
}
