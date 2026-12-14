"use client";

import { LeagueDraftPanel } from "@/components/league-draft-panel";
import { LeagueSettingsForm } from "@/components/league-settings-form";
import { LeagueMatchResultsAdmin } from "@/components/league-match-results-admin";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { LEAGUE_DRAFT_ID, type LeagueCategoryDraft, type LeagueDraft } from "@/lib/league-draft";

export function LeagueAdminPanel({ draft, isLoading, error, onSave, onReload, onBack }: {
  draft: LeagueDraft | null; isLoading: boolean; error: string | null;
  onSave: (categories: LeagueCategoryDraft[], revision: number) => Promise<LeagueDraft>;
  onReload: () => Promise<void>; onBack: () => void;
}) {
  return <>
    {draft ? <LeagueSettingsForm draft={draft} onSave={async (name, seasonStart, revision) => {
      const client = getSupabaseBrowserClient();
      if (!client) throw new Error("Lig bağlantısı kurulamadı.");
      const { error } = await client.rpc("save_league_settings", { p_id: LEAGUE_DRAFT_ID, p_name: name, p_season_start: seasonStart, p_expected_revision: revision });
      if (error) throw new Error(error.message);
      await onReload();
    }} /> : null}
    {draft ? <LeagueMatchResultsAdmin draft={draft} onSaved={onReload} /> : null}
    <LeagueDraftPanel draft={draft} isLoading={isLoading} error={error} onSave={onSave} onReload={() => { void onReload(); }} onBack={onBack} />
  </>;
}
