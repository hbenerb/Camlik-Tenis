export type CompetitionMatch = {
  id: string;
  categoryId: string;
  categoryName: string;
  groupNumber?: number;
  player1: string;
  player2: string;
  winner: string;
  score: string;
  playedAt: string | null;
  dateLabel?: string;
  venue?: string | null;
};
export type MatchScope = "all" | "day" | "week" | "month" | "range";
export type MatchFilters = {
  category: string; group: string; search: string; scope: MatchScope;
  anchor: string; from: string; to: string; sort: "newest" | "oldest";
};
export function competitionDateKey(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(date)
    : "";
}
export function matchDateRange(filters: MatchFilters): [string, string] {
  if (filters.scope === "all") return ["", ""];
  if (filters.scope === "range") return [filters.from, filters.to];
  if (filters.scope === "day") return [filters.anchor, filters.anchor];
  const date = new Date(`${filters.anchor}T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) return ["", ""];
  if (filters.scope === "week") {
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    const from = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() + 6);
    return [from, date.toISOString().slice(0, 10)];
  }
  const year = date.getUTCFullYear(), month = date.getUTCMonth();
  return [new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10), new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10)];
}
export function filterCompetitionMatches(matches: CompetitionMatch[], filters: MatchFilters) {
  const [from, to] = matchDateRange(filters);
  const normalize = (value: string) => value.normalize("NFC").toLocaleLowerCase("tr-TR").trim();
  const search = normalize(filters.search);
  return matches.filter(match => {
    const day = match.playedAt ? competitionDateKey(match.playedAt) : "";
    return (filters.category === "all" || match.categoryId === filters.category) &&
      (filters.group === "all" || String(match.groupNumber) === filters.group) &&
      (!search || normalize(`${match.player1} ${match.player2}`).includes(search)) &&
      ((!from && !to) || (Boolean(day) && (!from || day >= from) && (!to || day <= to)));
  }).sort((a, b) => {
    const aTime = a.playedAt ? new Date(a.playedAt).getTime() : NaN;
    const bTime = b.playedAt ? new Date(b.playedAt).getTime() : NaN;
    if (!Number.isFinite(aTime)) return Number.isFinite(bTime) ? 1 : a.id.localeCompare(b.id);
    if (!Number.isFinite(bTime)) return -1;
    return (filters.sort === "newest" ? bTime - aTime : aTime - bTime) || a.id.localeCompare(b.id);
  });
}
