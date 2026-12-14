"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Trophy } from "lucide-react";
import { LeaguePanel } from "@/components/league-panel";
import { LeaguePodiumIcon } from "@/components/league-podium-icon";
import { DEFAULT_TOURNAMENT_COLOR, getTournamentTextColor, TournamentDetailPanel } from "@/components/tournament-panel";
import { LEAGUE_COLOR, LEAGUE_DRAFT_ID, leagueMonthLabel, prepareLeagueCategories, type LeagueDraft } from "@/lib/league-draft";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { TournamentWithDetails } from "@/lib/types";

type ArchiveProps = {
  tournaments: TournamentWithDetails[];
  currentTime: Date;
  league: LeagueDraft | null;
  leagueLoading: boolean;
  leagueError: string | null;
};

type Season = Pick<LeagueDraft, "id" | "name" | "season_start" | "month_count">;
type SeasonRow = Season & { league_draft_categories: { entrants: { player_ids: string[] }[] }[] };
type Selection = { kind: "tournament" | "league"; id: string };

const dates = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function playerCount(categories: SeasonRow["league_draft_categories"]) {
  return new Set(categories.flatMap(category => category.entrants.flatMap(entry => entry.player_ids))).size;
}

function ArchiveItem({ title, date, players, color, icon, onOpen }: {
  title: string; date: string; players: number; color: string; icon: ReactNode; onOpen: () => void;
}) {
  return (
    <li className="min-w-0">
      <button type="button" onClick={onOpen} className="flex w-full min-w-0 items-center gap-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3 text-left hover:bg-[var(--theme-muted-surface)] sm:p-4">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-lg" style={{ backgroundColor: color, color: getTournamentTextColor(color) }}>
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-bold sm:text-base">{title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--theme-muted)]">
            <span>{date}</span>
            <span className="whitespace-nowrap rounded-full bg-[var(--theme-muted-surface)] px-2 py-0.5 tabular-nums">{players} oyuncu</span>
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="shrink-0 text-[var(--theme-muted)]" size={18} />
      </button>
    </li>
  );
}

function SavedLeague({ id, onBack }: { id: string; onBack: () => void }) {
  const [draft, setDraft] = useState<LeagueDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const client = getSupabaseBrowserClient();
  useEffect(() => {
    if (!client) return;
    let active = true;
    client.rpc("read_league_draft", { p_id: id }).then(({ data, error: failure }) => {
      if (!active) return;
      if (failure || !data) {
        setError("Lig sezonu yüklenemedi veya erişim izniniz kaldırıldı.");
        return;
      }
      try {
        prepareLeagueCategories(data.categories);
        setDraft(data as LeagueDraft);
      } catch {
        setError("Bu sezonun kategori bilgileri eksik veya geçersiz.");
      }
    });
    return () => { active = false; };
  }, [client, id]);
  return <LeaguePanel draft={draft} isLoading={Boolean(client && !draft && !error)} error={client ? error : "Lig bağlantısı kurulamadı."} onBack={onBack} />;
}

export function CompetitionArchive({ tournaments, currentTime, league, leagueLoading, leagueError }: ArchiveProps) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [otherSeasons, setOtherSeasons] = useState<SeasonRow[] | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const client = getSupabaseBrowserClient();
  const currentId = league?.id ?? LEAGUE_DRAFT_ID;

  useEffect(() => {
    if (!client) return;
    let active = true;
    client.from("league_drafts")
      .select("id, name, season_start, month_count, league_draft_categories(entrants:payload->entrants)")
      .neq("id", currentId)
      .order("season_start", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        setArchiveError(error ? "Diğer lig sezonları yüklenemedi." : null);
        setOtherSeasons((data ?? []) as SeasonRow[]);
      });
    return () => { active = false; };
  }, [client, currentId]);

  const back = () => setSelection(null);
  const tournament = selection?.kind === "tournament" && tournaments.find(item => item.id === selection.id);
  if (tournament) {
    return <TournamentDetailPanel currentTime={currentTime} tournaments={[tournament]} selectedTournamentId={tournament.id} onClose={back} />;
  }
  if (selection?.kind === "league") {
    if (selection.id === currentId) {
      return <LeaguePanel draft={league} isLoading={leagueLoading} error={leagueError} onBack={back} />;
    }
    return <SavedLeague key={selection.id} id={selection.id} onBack={back} />;
  }

  const seasons: SeasonRow[] = (otherSeasons ?? []).filter(item => item.id !== currentId);
  if (league) seasons.push({ ...league, league_draft_categories: league.categories });
  seasons.sort((a, b) => b.season_start.localeCompare(a.season_start));
  const loading = leagueLoading || Boolean(client && !otherSeasons);

  return (
    <section className="min-w-0 space-y-5" aria-label="Yarışma arşivi">
      <h2 className="text-xl font-bold">Geçmiş Turnuvalar ve Ligler</h2>
      <div className="space-y-2">
        <h3 className="text-sm font-bold">Turnuvalar</h3>
        <ul className="grid gap-2">
          {tournaments.slice().sort((a, b) => b.finals_end_date.localeCompare(a.finals_end_date)).map(item => (
            <ArchiveItem
              key={item.id}
              title={item.name}
              date={dates.formatRange(new Date(item.group_stage_start_date), new Date(item.finals_end_date))}
              players={item.players.length}
              color={item.color || DEFAULT_TOURNAMENT_COLOR}
              icon={<Trophy size={23} />}
              onOpen={() => setSelection({ kind: "tournament", id: item.id })}
            />
          ))}
        </ul>
        {!tournaments.length ? <p className="text-sm text-[var(--theme-muted)]">Arşivde turnuva yok.</p> : null}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-bold">Kayıtlı lig sezonları</h3>
        <ul className="grid gap-2">
          {seasons.map(item => {
            const first = leagueMonthLabel(0, item.season_start);
            const last = leagueMonthLabel(item.month_count - 1, item.season_start);
            return (
              <ArchiveItem
                key={item.id}
                title={item.name}
                date={item.name.includes(first) && item.name.includes(last) ? "Kayıtlı sezon" : `${first} – ${last}`}
                players={playerCount(item.league_draft_categories)}
                color={LEAGUE_COLOR}
                icon={<LeaguePodiumIcon accent={LEAGUE_COLOR} className="size-8" />}
                onOpen={() => setSelection({ kind: "league", id: item.id })}
              />
            );
          })}
        </ul>
        {loading ? <p role="status" className="text-sm text-[var(--theme-muted)]">Sezonlar yükleniyor…</p> : null}
        {leagueError || archiveError ? <p role="alert" className="text-sm text-[var(--theme-warning-text)]">{leagueError ?? archiveError}</p> : null}
        {!loading && !leagueError && !archiveError && !seasons.length ? <p className="text-sm text-[var(--theme-muted)]">Kayıtlı lig sezonu yok.</p> : null}
      </div>
    </section>
  );
}
