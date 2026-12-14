"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight, Trophy } from "lucide-react";
import { LeagueInstance } from "@/components/league-instance";
import { DefiligPanel } from "@/components/defilig-panel";
import { LeaguePodiumIcon } from "@/components/league-podium-icon";
import { DEFAULT_TOURNAMENT_COLOR, getTournamentTextColor, TournamentDetailPanel } from "@/components/tournament-panel";
import { LEAGUE_COLOR, LEAGUE_MONTH_COUNT, leagueMonthLabel } from "@/lib/league-draft";
import { DEFILIG_COLOR, defiligDeadlineLabel } from "@/lib/defilig";
import type { CompetitionRecord } from "@/lib/competition-catalog";
import type { Profile, TournamentWithDetails } from "@/lib/types";

type ArchiveProps = {
  tournaments: TournamentWithDetails[];
  currentTime: Date;
  competitions: CompetitionRecord[];
  userId: string;
  members: Profile[];
};

type Selection = { kind: "tournament" | CompetitionRecord["kind"]; id: string };

const dates = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function period(record: CompetitionRecord) {
  if (record.kind === "defilig") {
    return record.join_deadline ? `Son katılım ${defiligDeadlineLabel(record.join_deadline)}` : "Defilig";
  }
  if (!record.season_start) return "Lig";
  const first = leagueMonthLabel(0, record.season_start);
  const last = leagueMonthLabel(LEAGUE_MONTH_COUNT - 1, record.season_start);
  return record.name.includes(first) && record.name.includes(last) ? "Kayıtlı sezon" : `${first} – ${last}`;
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

export function CompetitionArchive({ tournaments, currentTime, competitions, userId, members }: ArchiveProps) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const archived = competitions.filter(record => !record.is_active && record.can_manage);
  const back = () => setSelection(null);
  const tournament = selection?.kind === "tournament" && tournaments.find(item => item.id === selection.id);
  if (tournament) {
    return <TournamentDetailPanel currentTime={currentTime} tournaments={[tournament]} selectedTournamentId={tournament.id} onClose={back} />;
  }
  const selected = archived.find(record => record.kind === selection?.kind && record.id === selection.id);
  if (selected?.kind === "league") {
    return <LeagueInstance id={selected.id} name={selected.name} revision={selected.revision} admin={false} archive onBack={back} />;
  }
  if (selected?.kind === "defilig") {
    return <DefiligPanel key={selected.id} competitionId={selected.id} userId={userId} members={members} readOnly onBack={back} />;
  }

  return (
    <section className="min-w-0 space-y-5" aria-label="Yarışma arşivi">
      <h2 className="text-xl font-bold">Geçmiş Turnuvalar ve Ligler</h2>
      {tournaments.length ? <div className="space-y-2">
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
      </div> : null}
      {(["league", "defilig"] as const).map(kind => {
        const records = archived.filter(record => record.kind === kind).sort((a, b) =>
          (b.season_start ?? b.join_deadline ?? "").localeCompare(a.season_start ?? a.join_deadline ?? ""));
        if (!records.length) return null;
        const color = kind === "league" ? LEAGUE_COLOR : DEFILIG_COLOR;
        return <div key={kind} className="space-y-2">
          <h3 className="text-sm font-bold">{kind === "league" ? "Kayıtlı lig sezonları" : "Defiligler"}</h3>
          <ul className="grid gap-2">
            {records.map(item => (
              <ArchiveItem
                key={item.id}
                title={item.name}
                date={period(item)}
                players={item.player_count}
                color={color}
                icon={<LeaguePodiumIcon accent={color} className="size-8" />}
                onOpen={() => setSelection({ kind, id: item.id })}
              />
            ))}
          </ul>
        </div>;
      })}
      {!tournaments.length && !archived.length ? <p className="text-sm text-[var(--theme-muted)]">Arşivde henüz kayıt yok.</p> : null}
    </section>
  );
}
