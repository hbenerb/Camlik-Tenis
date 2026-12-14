"use client";

import { useState } from "react";
import type { DefiligCommand, DefiligSnapshot } from "@/lib/defilig";
import type { Profile } from "@/lib/types";
import { defiligBox, defiligButton } from "./styles";

export function DefiligParticipants({ snapshot: s, members, busy, command }: { snapshot: DefiligSnapshot; members: Profile[]; busy: boolean; command: DefiligCommand }) {
  const [playerId, setPlayerId] = useState("");
  const [ladderId, setLadderId] = useState(s.ladders[0]?.id ?? "");
  const [entryId, setEntryId] = useState("");
  const player = s.players.find(p => p.id === playerId), account = s.accounts.find(a => a.player_id === playerId);
  const ladder = s.ladders.find(l => l.id === ladderId) ?? s.ladders[0], entry = ladder?.entries.find(e => e.id === entryId);
  return <div className="space-y-4">
    <details className={defiligBox}><summary className="cursor-pointer font-bold">Oyuncular ve hesap eşleştirmeleri ({s.accounts.length}/{s.players.length})</summary>
      <label className="mt-4 block text-sm">Oyuncu<select className="input mt-1" value={playerId} onChange={e => setPlayerId(e.target.value)}><option value="">Yeni oyuncu ekle</option>{s.players.map(p => <option key={p.id} value={p.id}>{p.display_name}{s.accounts.some(a => a.player_id === p.id) ? " · Hesap bağlı" : ""}</option>)}</select></label>
      <form key={`${playerId}:${player?.display_name}:${account?.user_id}`} className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); const form=e.currentTarget,f = new FormData(form); if (await command("save_player", { id: playerId || null, display_name: f.get("name"), user_id: f.get("account") || null }) && !playerId) form.reset(); }}>
        <label className="text-sm">Ad soyad<input className="input mt-1" name="name" required minLength={2} maxLength={100} defaultValue={player?.display_name ?? ""} /></label>
        <label className="text-sm">Uygulama hesabı<select name="account" className="input mt-1" defaultValue={account?.user_id ?? ""}><option value="">Henüz hesabı yok / eşleştirilmedi</option>{members.map(m => <option key={m.id} value={m.id}>{m.full_name ?? m.email}</option>)}</select></label>
        <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Her kişi yalnızca kendi hesabıyla eşleştirilir. Aynı oyuncunun farklı kategorileri ve çiftleri bu hesabı paylaşır. Açık maçı bulunan oyuncunun hesabı değiştirilemez.</p>
        <button className={defiligButton} type="submit" disabled={busy}>{player ? "Oyuncuyu güncelle" : "Oyuncuyu ekle"}</button>
      </form>
    </details>
    <details className={defiligBox}><summary className="cursor-pointer font-bold">Kategori katılımcıları ve çiftler</summary>
      <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm">Kategori<select className="input mt-1" value={ladder?.id ?? ""} onChange={e => { setLadderId(e.target.value); setEntryId(""); }}>{s.ladders.map(l => <option key={l.id} value={l.id}>{l.name}{l.enabled ? "" : " (kapalı)"}</option>)}</select></label>
        <label className="text-sm">Katılımcı<select className="input mt-1" value={entry?.id ?? ""} onChange={e => setEntryId(e.target.value)}><option value="">Yeni katılımcı / çift ekle</option>{ladder?.entries.map(e => <option key={e.id} value={e.id}>{e.rank}. {e.display_name}</option>)}</select></label></div>
      <form key={`${ladder?.id}:${entry?.id}:${entry?.player_ids.join(",")}`} className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void command("save_entry", { id: entry?.id ?? null, ladder_id: ladder?.id, player_ids: [f.get("first"), f.get("second")].filter(Boolean) }); }}>
        <label className="text-sm">{ladder?.kind === "doubles" ? "1. oyuncu" : "Oyuncu"}<select required name="first" className="input mt-1" defaultValue={entry?.player_ids[0] ?? ""}><option value="">Oyuncu seçin</option>{s.players.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
        {ladder?.kind === "doubles" ? <label className="text-sm">2. oyuncu<select required name="second" className="input mt-1" defaultValue={entry?.player_ids[1] ?? ""}><option value="">Partner seçin</option>{s.players.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label> : null}
        <button className={defiligButton} type="submit" disabled={busy}>Katılımcıyı kaydet</button>
        {entry ? <button className="secondary-button" type="button" disabled={busy} onClick={() => void command("archive_entry", { id: entry.id })}>Katılımcıyı pasife al</button> : null}
      </form>
      <p className="mt-3 text-xs text-[var(--theme-muted)]">Yeni katılımcılar en alt sıradan başlar. Pasife alınan katılımcının geçmiş maçları korunur; açık maç varken katılımcı değiştirilemez.</p>
      {s.inactive_entries.filter(e => e.ladder_id === ladder?.id).map(e => <div key={e.id} className="mt-3 flex items-center gap-3 text-sm"><span className="min-w-0 flex-1 break-words">{e.display_name} · Pasif</span><button type="button" className="secondary-button" disabled={busy} onClick={() => void command("restore_entry", { id: e.id })}>Yeniden katıl</button></div>)}
    </details>
    <details className={defiligBox} open={s.join_requests.some(r => r.status === "pending")}><summary className="cursor-pointer font-bold">Katılım / eşleştirme başvuruları ({s.join_requests.filter(r => r.status === "pending").length})</summary>
      {s.join_requests.filter(r => r.status === "pending").map(r => {
        const category = s.ladders.find(l => l.id === r.ladder_id);
        return <article key={r.id} className="mt-4 space-y-2 border-t border-[var(--theme-border)] pt-3 text-sm"><strong>{r.full_name ?? "Kullanıcı"}</strong><p>{category?.name} · {r.player_id ? `Mevcut oyuncu: ${s.players.find(p => p.id === r.player_id)?.display_name}` : "Yeni katılımcı"}{r.partner_user_id ? ` · Partner: ${members.find(m => m.id === r.partner_user_id)?.full_name ?? "Seçili kullanıcı"}` : ""}</p>
          {!category?.enabled ? <p>Başvuruyu onaylamak için önce kategoriyi açın.</p> : null}
          <div className="flex gap-2"><button type="button" className={defiligButton} disabled={busy || !category?.enabled} onClick={() => void command("review_join", { request_id: r.id, approved: true })}>Onayla</button><button type="button" className="secondary-button" disabled={busy} onClick={() => void command("review_join", { request_id: r.id, approved: false })}>Reddet</button></div></article>;
      })}
      {!s.join_requests.some(r => r.status === "pending") ? <p className="mt-3 text-sm text-[var(--theme-muted)]">Bekleyen başvuru yok.</p> : null}
    </details>
  </div>;
}
