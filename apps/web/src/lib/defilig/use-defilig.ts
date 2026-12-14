"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { DefiligCommand, DefiligSnapshot } from "@/lib/defilig";

const notices: Record<string, string> = {
  challenge: "Maç teklifi gönderildi.", accept: "Teklif kabul edildi.", decline: "Teklif reddedildi.",
  report: "Maç sonucu kaydedildi.", confirm: "Sonuç kesinleşti ve sıralama güncellendi.", dispute: "İtirazınız yöneticiye iletildi.",
  message: "Mesaj gönderildi.", request_join: "Başvurunuz yönetici onayına gönderildi.",
  review_join: "Başvuru sonuçlandırıldı.", settings: "Defilig ayarları kaydedildi.",
};
export function useDefilig(userId: string, competitionId: string, revision?: number, onSaved?: () => Promise<void>) {
  const [snapshot, setSnapshot] = useState<DefiligSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false), mutating = useRef(false), version = useRef(0);
  const supabase = getSupabaseBrowserClient();
  const load = useCallback(async () => {
    if (!supabase || mutating.current) return;
    const request = ++version.current;
    const { data, error: failure } = await supabase.rpc("read_defilig", { p_id: competitionId });
    if (!mounted.current || request !== version.current) return;
    if (failure || (data && String(data.settings?.id) !== competitionId)) {
      setSnapshot(null);
      setError(failure?.message ?? "Defilig yüklenemedi.");
    } else {
      setSnapshot(data as DefiligSnapshot | null);
      setError(null);
    }
    setLoaded(true);
  }, [supabase, competitionId]);
  useEffect(() => {
    mounted.current = true;
    const initial = window.setTimeout(() => { void load(); }, 0);
    const poll = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    const focus = () => { void load(); };
    window.addEventListener("focus", focus);
    return () => { mounted.current = false; window.clearTimeout(initial); window.clearInterval(poll); window.removeEventListener("focus", focus); };
  }, [load, userId]);
  const loadedRevision = snapshot?.settings.revision;
  useEffect(() => {
    if (!revision || !loadedRevision || loadedRevision >= revision) return;
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [revision, loadedRevision, load]);

  const command: DefiligCommand = async (action, payload) => {
    if (!supabase || !snapshot || String(snapshot.settings.id) !== competitionId || mutating.current) return false;
    mutating.current = true; version.current++; setBusy(true); setError(null); setNotice(null);
    const { data, error: failure } = await supabase.rpc("defilig_command", { p_id: competitionId, p_action: action, p_payload: payload, p_expected_revision: snapshot.settings.revision });
    mutating.current = false;
    if (!mounted.current) return false;
    setBusy(false);
    if (failure) {
      setError(failure.message);
      if (failure.code === "40001" || failure.code === "42501") {
        await load();
        void onSaved?.().catch(() => {});
      }
      return false;
    }
    if (String(data?.settings?.id) !== competitionId) {
      setError("Defilig bilgileri yenilenemedi.");
      await load();
      return false;
    }
    setSnapshot(data as DefiligSnapshot);
    void onSaved?.().catch(() => {});
    // Drag feedback stays with the list so a new banner cannot shift the drop target.
    if (action !== "reorder") setNotice(notices[action] ?? "Değişiklik kaydedildi.");
    return true;
  };
  return { snapshot, error, notice, loaded, busy, command, reload: load };
}
