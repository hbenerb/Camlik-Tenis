"use client";

import { useEffect, useState } from "react";
import { LeagueDraftPanel } from "@/components/league-draft-panel";
import { LeagueSettingsForm } from "@/components/league-settings-form";
import { LeagueMatchResultsAdmin } from "@/components/league-match-results-admin";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { LeagueCategoryDraft, LeagueDraft } from "@/lib/league-draft";

export function LeagueAdminPanel({ draft, isLoading, error, onSave, onSaved, onReload, onBack, onDirtyChange }: {
  draft: LeagueDraft | null; isLoading: boolean; error: string | null;
  onSave: (categories: LeagueCategoryDraft[], revision: number) => Promise<LeagueDraft>;
  onSaved: () => Promise<void>; onReload: () => void; onBack: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [matchesDirty, setMatchesDirty] = useState(false);
  const [draftDirty, setDraftDirty] = useState(false);
  const dirty = Boolean(draft && (settingsDirty || matchesDirty || draftDirty));
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  // A save reloads the entire league snapshot. Keep unrelated edits intact.
  const otherEdits = Boolean(draft && (settingsDirty || matchesDirty));
  return <>
    {dirty ? <p role="status" className="mb-3 text-sm text-[var(--theme-muted)]">
      Başka bir bölümü düzenlemeden önce bu bölümdeki değişiklikleri kaydedin veya geri alın.
    </p> : null}
    {draft ? <fieldset disabled={isLoading || draftDirty || matchesDirty} className="min-w-0">
      <LeagueSettingsForm draft={draft} onDirtyChange={setSettingsDirty} onSave={async (name, seasonStart, revision) => {
        const client = getSupabaseBrowserClient();
        if (!client) throw new Error("Lig bağlantısı kurulamadı.");
        const { error } = await client.rpc("save_league_settings", {
          p_id: draft.id, p_name: name, p_season_start: seasonStart, p_expected_revision: revision,
        });
        if (error) throw new Error(error.message);
        await onSaved();
      }} />
    </fieldset> : null}
    {draft ? <fieldset disabled={isLoading || draftDirty || settingsDirty} className="min-w-0">
      <LeagueMatchResultsAdmin draft={draft} onDirtyChange={setMatchesDirty} onSaved={onSaved} />
    </fieldset> : null}
    <fieldset disabled={otherEdits} className="min-w-0">
      <LeagueDraftPanel draft={draft} isLoading={isLoading} error={error} onSave={onSave} onReload={onReload} onBack={onBack} onDirtyChange={setDraftDirty} />
    </fieldset>
  </>;
}
