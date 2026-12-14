"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CompetitionRecord } from "./competition-catalog";
import type { CompetitionAccess } from "./competition-access";
import { getSupabaseBrowserClient } from "./supabase/client";

type Catalog = { owner: string; records: CompetitionRecord[]; access: CompetitionAccess };
const empty: CompetitionRecord[] = [];

export function useCompetitionCatalog(userId?: string) {
  const client = getSupabaseBrowserClient();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState(false);
  const pending = useRef<symbol | null>(null);
  const refresh = useCallback(async () => {
    if (!client || !userId) return;
    const version = Symbol();
    pending.current = version;
    const [records, access] = await Promise.all([
      client.rpc("list_competitions"),
      client.rpc("read_competition_access"),
    ]);
    if (pending.current !== version) return;
    pending.current = null;
    if (records.error || access.error || access.data?.user_id !== userId || !Array.isArray(records.data)) {
      setError(true);
      if (access.data?.user_id !== userId || records.error?.code === "42501") setCatalog(null);
      throw new Error("Yarışmalar alınamadı.");
    }
    setError(false);
    setCatalog({ owner: userId, records: records.data, access: access.data });
  }, [client, userId]);

  useEffect(() => {
    if (!userId) return;
    const load = () => { if (!document.hidden && !pending.current) void refresh().catch(() => {}); };
    const initial = window.setTimeout(load, 0);
    const poll = window.setInterval(load, 60_000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      pending.current = null;
      window.clearInterval(poll);
      window.clearTimeout(initial);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [refresh, userId]);

  const current = catalog?.owner === userId ? catalog : null;
  return { records: current?.records ?? empty, access: current?.access ?? null, refresh, error: userId && error };
}
