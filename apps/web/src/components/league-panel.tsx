"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { LEAGUE_COLOR, leagueEntryGroup, type LeagueDraft } from "@/lib/league-draft";
import { leagueResultMatches, type LeagueMatchResult } from "@/lib/league-match-results";
import { CompetitionTabs } from "@/components/competition-ui";
import { CompetitionCategoryTabs } from "@/components/competition-category-tabs";
import { CompetitionMatchHistory } from "@/components/competition-match-history";

export function LeaguePanel({ name, archive = false, draft, isLoading, error, onBack }: {
  name: string; archive?: boolean;
  draft: LeagueDraft | null; isLoading: boolean; error: string | null; onBack: () => void;
}) {
  const [tab, setTab] = useState<"standings" | "matches">("standings");
  const [category, setCategory] = useState("");
  const [group, setGroup] = useState("all");
  const [results, setResults] = useState<LeagueMatchResult[]>([]);
  const [resultsError, setResultsError] = useState<string | null>(null);
  const [resultsLoaded, setResultsLoaded] = useState(false);
  const supabase = getSupabaseBrowserClient();
  useEffect(() => {
    if (!draft || !supabase) return;
    let active = true;
    supabase.rpc("read_league_match_results", { p_id: draft.id }).then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) setResultsError(`Lig maçları yüklenemedi: ${failure.message}`);
      else { setResults(data as LeagueMatchResult[]); setResultsError(null); }
      setResultsLoaded(true);
    });
    return () => { active = false; };
  }, [draft, supabase]);
  const selected = draft?.categories.find(item => item.key === category) ?? draft?.categories[0];
  const selectedGroup = group === "all" || Number(group) <= (selected?.group_sizes.length ?? 0) ? group : "all";
  const ranked = selected?.entrants.map((entry, index) => ({ entry, rank: index + 1, group: leagueEntryGroup(selected, entry.id) })) ?? [];
  return <section aria-label={draft?.name ?? name} className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="secondary-button gap-2" onClick={onBack}><ArrowLeft size={16} /> {archive ? "Arşive dön" : "Geri"}</button>
      <h2 className="min-w-0 break-words text-xl font-bold">{draft?.name ?? name}</h2>
      {archive ? <span className="flex items-center gap-1 text-xs text-[var(--theme-muted)]"><ShieldCheck size={14} /> Admin</span> : null}
    </div>
    {draft ? <CompetitionTabs value={tab} onChange={setTab} color={LEAGUE_COLOR} /> : null}
    {error ? <p role="alert" className="text-sm text-[var(--theme-warning-text)]">{error}</p> : null}
    {!draft && !error ? <p role="status" className="text-sm">{isLoading ? "Lig yükleniyor…" : "Henüz Lig listesi bulunmuyor."}</p> : null}
    {draft ? <>
      {tab === "standings" && selected ? <div className="rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-4">
        <div className="grid gap-3">
          <CompetitionCategoryTabs
            categories={draft.categories.map(item => ({ id: item.key, name: item.name, count: item.entrants.length }))}
            value={selected.key}
            onChange={id => { setCategory(id); setGroup("all"); }}
            color={LEAGUE_COLOR}
          />
          <label className="text-sm font-semibold">Grup<select className="input mt-1" value={selectedGroup} onChange={event => setGroup(event.target.value)}><option value="all">Tüm gruplar</option>{selected.group_sizes.map((size, index) => <option key={index} value={index + 1}>Grup {index + 1} ({size})</option>)}</select></label>
        </div>
        <ol className="mt-4 divide-y divide-[var(--theme-border)]" aria-label={`${selected.name} sıralaması`}>
          {ranked.filter(item => selectedGroup === "all" || String(item.group?.group_number) === selectedGroup).map(({ entry, rank, group: entryGroup }, index, visible) => <li key={entry.id} className="min-w-0">
            {entryGroup && (index === 0 || visible[index - 1].group?.group_number !== entryGroup.group_number) ? <div className="flex justify-between gap-2 rounded-md bg-[var(--theme-muted-surface)] px-3 py-2 text-xs font-bold"><span>Grup {entryGroup.group_number}</span><span>{selected.group_sizes[entryGroup.group_number - 1]} {selected.kind === "doubles" ? "çift" : "oyuncu"}</span></div> : null}
            <div className="flex min-w-0 items-center gap-3 py-3 text-sm"><span className="w-7 shrink-0 text-right font-bold text-[#2563eb]">{rank}.</span><span className="min-w-0 flex-1 break-words">{entry.display_name}</span><span className="shrink-0 rounded-full border border-[var(--theme-border)] px-2 py-1 text-[11px] text-[var(--theme-muted)]">{entryGroup ? `Grup ${entryGroup.group_number}` : "Grup bekliyor"}</span></div>
          </li>)}
        </ol>
      </div> : null}
      {tab === "matches" ? <>{resultsError ? <p role="alert" className="text-sm text-[var(--theme-warning-text)]">{resultsError}</p> : !resultsLoaded ? <p role="status" className="text-sm">Lig maçları yükleniyor…</p> : <CompetitionMatchHistory matches={leagueResultMatches(results)} categories={draft.categories.map(item => ({ id: item.key, name: item.name }))} color={LEAGUE_COLOR} groups />}</> : null}
    </> : null}
  </section>;
}
