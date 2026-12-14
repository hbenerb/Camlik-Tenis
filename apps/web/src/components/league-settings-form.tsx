"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { LeagueDraft } from "@/lib/league-draft";

export function LeagueSettingsForm({ draft, onSave, onDirtyChange }: {
  draft: LeagueDraft;
  onSave: (name: string, seasonStart: string, revision: number) => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [edits, setEdits] = useState<{ name: string; month: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const month = draft.season_start.slice(0, 7);
  const values = edits ?? { name: draft.name, month };
  const dirty = values.name !== draft.name || values.month !== month;
  useEffect(() => { onDirtyChange(dirty || busy); }, [dirty, busy, onDirtyChange]);

  function change(next: typeof values) {
    setEdits(next.name === draft.name && next.month === month ? null : next);
    setMessage(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await onSave(values.name.trim(), `${values.month}-01`, draft.revision);
      setEdits(null);
      setMessage("Lig ayarları kaydedildi.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ayarlar kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="mb-5 grid gap-4 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-4 sm:grid-cols-2">
    <h2 className="break-words text-lg font-bold sm:col-span-2">{draft.name}</h2>
    <label className="min-w-0 text-sm">Lig adı
      <input name="name" className="input mt-1" value={values.name} disabled={busy} onChange={e => change({ ...values, name: e.target.value })} maxLength={100} required />
    </label>
    <label className="min-w-0 text-sm">Sezon başlangıç ayı
      <input name="month" type="month" className="input mt-1" value={values.month} disabled={busy} onChange={e => change({ ...values, month: e.target.value })} required />
    </label>
    <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Sezon 12 aydır. Kategori sıralamasını ve grup büyüklüklerini aşağıdan düzenleyebilirsiniz.</p>
    <button type="submit" className="primary-button" disabled={busy || !values.name.trim()}>Lig ayarlarını kaydet</button>
    {dirty ? <button type="button" className="secondary-button" disabled={busy} onClick={() => change({ name: draft.name, month })}>Geri al</button> : null}
    {message ? <p role="status" className="self-center text-sm">{message}</p> : null}
  </form>;
}
