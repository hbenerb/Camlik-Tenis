"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { CalendarDays, Check, Plus, Users } from "lucide-react";
import { CompetitionDialog } from "@/components/competition-ui";
import type { Audience, CatalogKind, CompetitionRecord } from "@/lib/competition-catalog";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const names = { league: "Lig", defilig: "Defilig" };
const audiences: Record<Audience, string> = {
  admins: "Yalnızca adminler",
  trainers: "Adminler ve hocalar",
  all: "Tüm kullanıcılar",
};
const card = "min-w-0 space-y-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3 sm:p-4";
const warning = "text-sm text-[var(--theme-warning-text)]";

type ManagerProps = {
  kind: CatalogKind;
  competitions: CompetitionRecord[];
  globalAdmin: boolean;
  onRefresh: () => Promise<void>;
  children: (record: CompetitionRecord, onDirtyChange: (dirty: boolean) => void) => ReactNode;
};

function period(record: CompetitionRecord) {
  const start = record.kind === "league" ? record.season_start : record.join_deadline;
  if (!start) return "";
  const date = new Date(`${start}T00:00:00Z`);
  if (record.kind === "league") {
    return new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
  }
  return `Son katılım ${new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "UTC" }).format(date)}`;
}

export function CompetitionManager({ kind, competitions, globalAdmin, onRefresh, children }: ManagerProps) {
  const records = competitions.filter(item => item.kind === kind && item.can_manage);
  const [selectedId, setSelectedId] = useState(records[0]?.id ?? "");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [visibility, setVisibility] = useState<Pick<CompetitionRecord, "is_active" | "audience" | "revision"> | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const record = records.find(item => item.id === selectedId);
  const status = visibility ?? record;
  const visibilityChanged = Boolean(record && visibility &&
    (record.is_active !== visibility.is_active || record.audience !== visibility.audience));
  const label = names[kind];

  function select(id: string) {
    setSelectedId(id);
    setVisibility(null);
    setDirty(false);
    setError("");
    setNotice("");
  }

  // Keep a stable selection when the catalog is refreshed or sorted. Never keep
  // rendering an editor for an ID that has disappeared from the user's grants.
  if (!record && selectedId !== (records[0]?.id ?? "")) select(records[0]?.id ?? "");
  if (!globalAdmin && (creating || visibility)) {
    setCreating(false);
    setVisibility(null);
    setError("");
    setNotice("");
  }

  function canSwitch() {
    return !(dirty || visibilityChanged) || window.confirm("Kaydedilmemiş değişiklikleriniz var. Kaydetmeden devam etmek istiyor musunuz?");
  }

  function editVisibility(active: boolean, audience: Audience) {
    if (!record || !globalAdmin) return;
    setVisibility(active === record.is_active && audience === record.audience ? null : {
      is_active: active, audience, revision: visibility?.revision ?? record.revision,
    });
    setNotice("");
    setError("");
  }

  async function saveVisibility() {
    if (!globalAdmin || !record || !visibility || !visibilityChanged || busy || dirty) return;
    const client = getSupabaseBrowserClient();
    if (!client) { setError("Bağlantı kurulamadı."); return; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: failure } = await client.rpc("set_competition_visibility", {
        p_kind: kind, p_id: record.id, p_is_active: visibility.is_active,
        p_audience: visibility.audience, p_expected_revision: visibility.revision,
      });
      if (failure) {
        setError(failure.message);
        if (failure.code === "40001" || failure.code === "42501") {
          setVisibility(null);
          await onRefresh();
        }
        return;
      }
      setVisibility(null);
      await onRefresh();
      setNotice("Durum ve görünürlük kaydedildi.");
    } catch {
      setError("Güncel durum alınamadı. Sayfayı yenileyip kontrol edin.");
    } finally {
      setBusy(false);
    }
  }

  const showChooser = globalAdmin || records.length !== 1;
  const date = record ? period(record) : "";
  return (
    <div className="min-w-0 space-y-4">
      {showChooser ? <section aria-label={`${label} yönetim seçenekleri`} className={card}>
        <div className="flex flex-wrap items-end gap-2">
          {record ? (
            <label className="min-w-0 flex-[1_1_10rem] text-sm font-semibold">
              {label} seç
              <select className="input mt-1" value={record.id} disabled={busy}
                onChange={event => { if (canSwitch()) select(event.target.value); }}>
                {records.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          ) : <p className="flex-1 self-center text-sm text-[var(--theme-muted)]">Yönetebileceğiniz {kind === "league" ? "lig" : "Defilig"} yok.</p>}
          {globalAdmin ? (
            <button type="button" className="primary-button shrink-0" disabled={busy}
              onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" size={17} /> Yeni {label}
            </button>
          ) : null}
        </div>
        {record && status ? <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--theme-muted)]">
            <span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" size={14} />{record.player_count} oyuncu</span>
            {date ? <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" size={14} />{date}</span> : null}
            {!globalAdmin ? <span>{record.is_active ? "Aktif" : "Pasif"} · {audiences[record.audience]}</span> : null}
          </div>
          {globalAdmin ? (
            <div className="space-y-3 border-t border-[var(--theme-border)] pt-3">
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)]">
                <div role="group" aria-label="Durum" className="grid grid-cols-2 gap-1 rounded-md bg-[var(--theme-muted-surface)] p-1">
                  {[true, false].map(active => (
                    <button type="button" key={String(active)} aria-pressed={status.is_active === active} disabled={busy}
                      className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-md ${status.is_active === active
                        ? active ? "bg-[var(--theme-success-bg)] text-[var(--theme-success-text)] shadow-sm" : "bg-[var(--theme-panel)] shadow-sm"
                        : "text-[var(--theme-muted)]"}`}
                      onClick={() => editVisibility(active, status.audience)}>
                      {status.is_active === active ? <Check aria-hidden="true" size={16} /> : null}
                      <span className="text-sm font-semibold">{active ? "Aktif" : "Pasif"}</span>
                    </button>
                  ))}
                </div>
                <label className="min-w-0 text-sm font-semibold">Görünürlük
                  <select className="input mt-1" disabled={busy} value={status.audience}
                    onChange={event => editVisibility(status.is_active, event.target.value as Audience)}>
                    {Object.entries(audiences).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                  </select>
                </label>
              </div>
              {visibilityChanged ? <>
                {dirty ? <p className="text-sm text-[var(--theme-muted)]">Önce aşağıdaki düzenlemeleri kaydedin.</p> : null}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="primary-button" disabled={busy || dirty} onClick={saveVisibility}>Görünürlüğü kaydet</button>
                  <button type="button" className="secondary-button" disabled={busy} onClick={() => { setVisibility(null); setError(""); }}>Vazgeç</button>
                </div>
              </> : null}
            </div>
          ) : null}
        </> : null}
        {error ? <p role="alert" className={warning}>{error}</p> : null}
        {notice ? <p role="status" className="text-sm text-[var(--theme-success-text)]">{notice}</p> : null}
      </section> : null}
      {record ? children(record, setDirty) : null}
      {globalAdmin && creating ? (
        <NewCompetition kind={kind} records={records} selectedId={selectedId} canSwitch={canSwitch}
          onClose={() => setCreating(false)}
          onCreated={async id => {
            await onRefresh();
            select(id);
            setCreating(false);
            setNotice(`${label} oluşturuldu. Durumu pasif, görünürlüğü yalnızca adminler.`);
          }}
        />
      ) : null}
    </div>
  );
}

function NewCompetition({ kind, records, selectedId, canSwitch, onClose, onCreated }: {
  kind: CatalogKind; records: CompetitionRecord[]; selectedId: string; canSwitch: () => boolean;
  onClose: () => void; onCreated: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdId, setCreatedId] = useState("");
  const isLeague = kind === "league";
  const label = names[kind];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const input = new FormData(event.currentTarget);
    const name = String(input.get("name") ?? "").trim();
    const start = String(input.get("date") ?? "");
    const source = String(input.get("source") ?? "");
    const client = getSupabaseBrowserClient();
    if (!client) { setError("Bağlantı kurulamadı."); return; }
    if (!createdId && !name) { setError(`${label} adını girin.`); return; }
    if (!createdId && !canSwitch()) return;
    setBusy(true);
    setError("");
    try {
      if (createdId) { await onCreated(createdId); return; }
      const { data, error: failure } = await client.rpc("create_competition", {
        p_kind: kind, p_name: name, p_source_id: source || null,
        p_start_date: isLeague ? `${start}-01` : start,
      });
      if (failure || !data) { setError(failure?.message ?? "Kayıt oluşturulamadı."); return; }
      setCreatedId(data);
      await onCreated(data);
    } catch {
      setError("Güncel liste alınamadı. Sayfayı yenileyip kontrol edin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <CompetitionDialog title={`Yeni ${label}`} onClose={onClose} busy={busy}>
      <form className="space-y-4" onSubmit={submit}>
        <fieldset className="min-w-0 space-y-3" disabled={busy || Boolean(createdId)}>
          <label className="block text-sm font-semibold">{label} adı
            <input name="name" className="input mt-1" required maxLength={isLeague ? 100 : 80} />
          </label>
          <label className="block text-sm font-semibold">{isLeague ? "Sezon başlangıç ayı" : "Son katılım tarihi"}
            <input name="date" className="input mt-1" type={isLeague ? "month" : "date"} required />
          </label>
          <label className="block text-sm font-semibold">{isLeague ? "Şablon lig" : "Oyuncu listesi"}
            <select name="source" className="input mt-1" defaultValue={isLeague ? selectedId : ""} required={isLeague}>
              {isLeague ? <option value="" disabled>Lig seçin</option> : <option value="">Boş listeyle başla</option>}
              {records.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <p className="text-sm text-[var(--theme-muted)]">
            {isLeague
              ? "Seçilen ligin katılımcıları ve grupları kopyalanır. Yeni sezon ayın ilk günü başlar."
              : "Boş listeyle başlayabilir veya başka bir Defilig’in oyuncularını kopyalayabilirsiniz."}
            {" "}Maç sonuçları aktarılmaz.
          </p>
          <p className="rounded-md bg-[var(--theme-muted-surface)] p-3 text-sm">Yeni {isLeague ? "lig" : "Defilig"} pasif oluşturulur. Başlangıçta yalnızca adminler görebilir.</p>
        </fieldset>
        {isLeague && !records.length ? <p role="alert" className={warning}>Şablon olarak kullanılabilecek lig yok.</p> : null}
        {error ? <p role="alert" className={warning}>{error}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>{createdId ? "Kapat" : "Vazgeç"}</button>
          <button type="submit" className="primary-button" disabled={busy || (isLeague && !records.length)}>
            {createdId ? "Listeyi yenile" : `${label} oluştur`}
          </button>
        </div>
      </form>
    </CompetitionDialog>
  );
}
