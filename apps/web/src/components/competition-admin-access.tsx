"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { CompetitionKind } from "@/lib/competition-access";
import type { CompetitionRecord } from "@/lib/competition-catalog";
import type { Profile, TournamentWithDetails } from "@/lib/types";

type GrantRow = { user_id: string; full_name: string | null; kind: CompetitionKind; resource_id: string };
const labels = { tournament: "Turnuva", league: "Lig", defilig: "Defilig" };

export function CompetitionAdminAccess({ members, tournaments, competitions }: {
  members: Profile[]; tournaments: TournamentWithDetails[]; competitions: CompetitionRecord[];
}) {
  const [grants, setGrants] = useState<GrantRow[]>([]);
  const [userId, setUserId] = useState("");
  const [kind, setKind] = useState<CompetitionKind>("defilig");
  const [resourceId, setResourceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const supabase = getSupabaseBrowserClient();
  useEffect(() => {
    let active = true;
    supabase?.rpc("list_competition_admins").then(({ data, error }) => {
      if (!active) return;
      if (error) setMessage(error.message); else setGrants(data as GrantRow[]);
    });
    return () => { active = false; };
  }, [supabase]);
  const options = kind === "tournament" ? tournaments : competitions.filter(item => item.kind === kind && item.can_manage);
  const selectedResource = resourceId
    ? options.find(item => item.id === resourceId)?.id ?? ""
    : options.length === 1 ? options[0].id : "";
  async function save(target: string, scope: CompetitionKind, id: string, enabled: boolean) {
    if (!supabase || busy || !target || !id) return;
    setBusy(true); setMessage(null);
    const { data, error } = await supabase.rpc("set_competition_admin", { p_user_id: target, p_kind: scope, p_id: id, p_enabled: enabled });
    if (error) setMessage(error.message);
    else { setGrants(data as GrantRow[]); setMessage(enabled ? "Yönetim yetkisi verildi. Kullanıcının sayfayı yenilemesi yeterli." : "Yönetim yetkisi kaldırıldı."); }
    setBusy(false);
  }
  function resourceName(grant: GrantRow) {
    if (grant.kind === "tournament") return tournaments.find(item => item.id === grant.resource_id)?.name ?? "Silinmiş turnuva";
    return competitions.find(item => item.kind === grant.kind && item.id === grant.resource_id)?.name ?? "Kayıt bulunamadı";
  }
  return <section className="space-y-4 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-4">
    <h2 className="text-xl font-bold">Turnuva ve lig yöneticileri</h2>
    <p className="text-sm text-[var(--theme-muted)]">Bir kişiye yalnızca seçili yarışmanın yönetimini açın. Genel admin rolü, üye yönetimi, kort ve kulüp ayarları bu yetkiye dahil değildir.</p>
    <form className="grid gap-3 sm:grid-cols-2 [&>label]:min-w-0" onSubmit={event => { event.preventDefault(); void save(userId, kind, selectedResource, true); }}>
      <label className="text-sm">Kişi<select className="input mt-1" required value={userId} onChange={event => setUserId(event.target.value)}><option value="">Kişi seçin</option>{members.map(member => <option key={member.id} value={member.id}>{member.full_name ?? member.email}</option>)}</select></label>
      <label className="text-sm">Yönetim türü<select className="input mt-1" value={kind} onChange={event => { setKind(event.target.value as CompetitionKind); setResourceId(""); }}>{Object.entries(labels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label className="text-sm">Yetki verilecek yarışma
        <select className="input mt-1" required disabled={!options.length || busy} value={selectedResource} onChange={event => setResourceId(event.target.value)}>
          <option value="" disabled>{options.length ? "Yarışma seçin" : "Bu türde kayıt yok"}</option>
          {options.map(option => <option key={option.id} value={option.id}>{option.name}{option.is_active ? "" : " · Pasif"}</option>)}
        </select>
      </label>
      <button className="primary-button self-end" type="submit" disabled={busy || !userId || !selectedResource}>Yönetim yetkisi ver</button>
    </form>
    {message ? <p role="status" className="text-sm">{message}</p> : null}
    <ul className="divide-y divide-[var(--theme-border)]">{grants.map(grant => <li key={`${grant.user_id}:${grant.kind}:${grant.resource_id}`} className="flex flex-wrap items-center gap-3 py-3 text-sm"><span className="min-w-0 flex-1 break-words"><strong>{grant.full_name ?? "Kullanıcı"}</strong><span className="mt-1 block text-xs text-[var(--theme-muted)]">{labels[grant.kind]} · {resourceName(grant)}</span></span><button className="secondary-button" type="button" disabled={busy} onClick={() => void save(grant.user_id, grant.kind, grant.resource_id, false)}>Yetkiyi kaldır</button></li>)}</ul>
    {!grants.length ? <p className="text-sm text-[var(--theme-muted)]">Henüz özel yönetici atanmamış.</p> : null}
  </section>;
}

export function ScopedCompetitionDashboard({ league, defilig, tournament, archive }: { archive?: ReactNode; league?: ReactNode; defilig?: ReactNode; tournament?: ReactNode }) {
  const options = ([['defilig', 'Defilig', defilig], ['league', 'Lig', league], ['tournament', 'Turnuvalar', tournament], ['archive', 'Arşiv', archive]] as const).filter(option => Boolean(option[2]));
  const [selected, setSelected] = useState<string>(options[0]?.[0] ?? "");
  const active = options.find(option => option[0] === selected) ?? options[0];
  if (options.length === 1) return active[2];
  return <div className="space-y-4"><h2 className="text-xl font-bold">Yarışma Yönetimi</h2><div className="flex flex-wrap gap-2">{options.map(([id, label]) => <button key={id} type="button" aria-pressed={active?.[0] === id} className={active?.[0] === id ? "primary-button" : "secondary-button"} onClick={() => setSelected(id)}>{label}</button>)}</div>{active?.[2] ?? <p>Bu hesap için yönetim yetkisi bulunmuyor.</p>}</div>;
}
