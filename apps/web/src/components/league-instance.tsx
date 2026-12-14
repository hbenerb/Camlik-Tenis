"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { prepareLeagueCategories, type LeagueCategoryDraft, type LeagueDraft } from "@/lib/league-draft";
import { LeagueAdminPanel } from "./league-admin-panel";
import { LeaguePanel } from "./league-panel";

type LeagueInstanceProps = {
  id: string;
  name: string;
  admin: boolean;
  archive?: boolean;
  revision?: number;
  onBack: () => void;
  onSaved?: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
};

export function LeagueInstance(props: LeagueInstanceProps) {
  // Never reuse the previous league's editor, results or in-flight reads.
  return <LeagueView key={`${props.id}:${props.admin}`} {...props} />;
}

function LeagueView({ id, name, admin, archive, revision, onBack, onSaved, onDirtyChange }: LeagueInstanceProps) {
  const [draft, setDraft] = useState<LeagueDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const request = useRef<symbol | null>(null);
  const client = getSupabaseBrowserClient();

  const load = useCallback(async () => {
    const token = Symbol();
    request.current = token;
    setLoading(true);
    setError(null);
    try {
      if (!client) throw new Error("Lig bağlantısı kurulamadı.");
      const { data, error: failure } = await client.rpc("read_league_draft", { p_id: id });
      if (token !== request.current) return null;
      if (failure) {
        if (failure.code === "42501") {
          setDraft(null);
          throw new Error("Bu lige erişiminiz yok.");
        }
        throw new Error("Lig yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin.");
      }
      if (!data || data.id !== id) {
        setDraft(null);
        throw new Error("Lig bulunamadı veya erişim izniniz kaldırıldı.");
      }
      if (!Array.isArray(data.categories)) throw new Error("Lig kategorileri yüklenemedi.");
      prepareLeagueCategories(data.categories);
      const loaded = data as LeagueDraft;
      setDraft(loaded);
      return loaded;
    } catch (failure) {
      if (token === request.current) setError(failure instanceof Error ? failure.message : "Lig yüklenemedi.");
      return null;
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, [client, id]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => {
      window.clearTimeout(timer);
      request.current = null;
    };
  }, [load]);

  const currentRevision = draft?.revision;
  useEffect(() => {
    if (!currentRevision || !revision || revision <= currentRevision || dirty) return;
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [revision, currentRevision, dirty, load]);

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  async function afterSave() {
    if (!request.current) return null;
    const saved = await load();
    if (request.current) await onSaved?.();
    return saved;
  }

  async function save(categories: LeagueCategoryDraft[], expectedRevision: number) {
    if (!admin || !client || !draft || draft.id !== id) throw new Error("Lig yönetimi için yetkiniz bulunmuyor.");
    const { error: failure } = await client.rpc("save_league_draft", {
      p_id: id,
      p_expected_revision: expectedRevision,
      p_categories: prepareLeagueCategories(categories),
    });
    if (failure) {
      throw new Error(failure.code === "40001"
        ? "Lig başka bir yönetici tarafından güncellendi. Düzenlemeleriniz korunuyor. Güncel kaydı yeniden yükleyin."
        : failure.message);
    }
    const saved = await afterSave();
    if (!saved) throw new Error("Kayıt tamamlandı ancak lig okunamadı. Yeniden yükleyin.");
    return saved;
  }

  if (!admin) {
    return <LeaguePanel name={name} archive={archive} draft={draft} isLoading={loading} error={error} onBack={onBack} />;
  }
  return <LeagueAdminPanel
    draft={draft}
    isLoading={loading}
    error={error}
    onSave={save}
    onSaved={async () => { await afterSave(); }}
    onReload={() => { void load(); }}
    onBack={onBack}
    onDirtyChange={setDirty}
  />;
}
