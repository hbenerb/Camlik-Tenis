"use client";

import { useState, type FormEvent } from "react";
import type { LeagueDraft } from "@/lib/league-draft";

export function LeagueSettingsForm({ draft, onSave }: {
  draft: LeagueDraft;
  onSave: (name: string, seasonStart: string, revision: number) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    setBusy(true); setMessage(null);
    try {
      await onSave(String(form.get("name")), `${form.get("month")}-01`, draft.revision);
      setMessage("Lig ayarları kaydedildi.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Ayarlar kaydedilemedi."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="mb-5 grid gap-4 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-4 sm:grid-cols-2">
    <h2 className="text-lg font-bold sm:col-span-2">Lig ayarları</h2>
    <label className="text-sm">Lig adı<input name="name" className="input mt-1" defaultValue={draft.name} maxLength={100} required /></label>
    <label className="text-sm">Sezon başlangıç ayı<input name="month" type="month" className="input mt-1" defaultValue={draft.season_start.slice(0, 7)} required /></label>
    <p className="text-xs text-[var(--theme-muted)] sm:col-span-2">Sezon 12 aydır. Kategori sıralaması ve grup büyüklüklerini aşağıdaki Lig alanından düzenleyebilirsiniz. Lig yalnızca adminlere görünür.</p>
    <button type="submit" className="primary-button" disabled={busy}>Lig ayarlarını kaydet</button>
    {message ? <p role="status" className="self-center text-sm">{message}</p> : null}
  </form>;
}
