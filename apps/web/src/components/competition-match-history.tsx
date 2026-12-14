"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import { competitionDateKey, filterCompetitionMatches, matchDateRange, type CompetitionMatch, type MatchFilters, type MatchScope } from "@/lib/competition-matches";

const box = "min-w-0 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-4";
const dayLabel = (key: string) => key ? new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`)) : "Tarih belirtilmedi";

export function CompetitionMatchHistory({ matches, categories, color, groups = false }: {
  matches: CompetitionMatch[]; categories: { id: string; name: string }[]; color: string; groups?: boolean;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<MatchFilters>(() => ({ category: "all", group: "all", search: "", scope: "all", anchor: competitionDateKey(new Date().toISOString()), from: "", to: "", sort: "newest" }));
  const change = (next: Partial<MatchFilters>) => setFilters(current => ({ ...current, ...next }));
  const filtered = filterCompetitionMatches(matches, filters);
  const groupOptions = [...new Set(matches.filter(m => filters.category === "all" || m.categoryId === filters.category).flatMap(m => m.groupNumber ? [m.groupNumber] : []))].sort((a, b) => a - b);
  const count = Number(filters.category !== "all") + Number(filters.group !== "all") + Number(Boolean(filters.search.trim())) + Number(filters.scope === "range" && Boolean(filters.from || filters.to)) + Number(filters.sort !== "newest");
  const grouped = new Map<string, CompetitionMatch[]>();
  for (const match of filtered) {
    const day = match.playedAt ? competitionDateKey(match.playedAt) : "";
    grouped.set(day, [...(grouped.get(day) ?? []), match]);
  }
  const [from, to] = matchDateRange(filters);
  function move(direction: number) {
    const date = new Date(`${filters.anchor}T12:00:00Z`);
    if (filters.scope === "month") date.setUTCMonth(date.getUTCMonth() + direction, 1);
    else date.setUTCDate(date.getUTCDate() + direction * (filters.scope === "week" ? 7 : 1));
    change({ anchor: date.toISOString().slice(0, 10) });
  }
  return <section aria-label="Maç geçmişi" className="min-w-0 space-y-4">
    <div className={box}>
      <div className="grid grid-cols-[minmax(0,1fr)_44px] gap-2">
        <div className="grid grid-cols-5 gap-1 rounded-md border border-[var(--theme-border)] p-1">
          {([["all", "Tümü"], ["day", "Gün"], ["week", "Hafta"], ["month", "Ay"], ["range", "Aralık"]] as [MatchScope, string][]).map(([key, label]) => <button type="button" aria-pressed={filters.scope === key} className="min-h-9 min-w-0 whitespace-nowrap rounded px-1 !text-xs font-semibold sm:!text-sm" key={key} onClick={() => change({ scope: key })} style={filters.scope === key ? { backgroundColor: color, color: "white" } : undefined}>{label}</button>)}
        </div>
        <button type="button" aria-label="Maç filtreleri" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(current => !current)} className="secondary-button relative !px-2" style={filtersOpen || count ? { backgroundColor: color, color: "white" } : undefined}><SlidersHorizontal size={18} />{count ? <span className="absolute -right-1 -top-1 rounded-full bg-[var(--theme-text)] px-1 text-[10px] text-[var(--theme-surface)]">{count}</span> : null}</button>
      </div>
      {filters.scope !== "all" && filters.scope !== "range" ? <div className="mt-3 grid grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-2">
        <button type="button" className="secondary-button !px-2" aria-label="Önceki dönem" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
        <label className="min-w-0 text-center text-xs"><span className="sr-only">Maç tarihi</span><input type="date" className="input !min-h-10" value={filters.anchor} onChange={event => { if (event.target.value) change({ anchor: event.target.value }); }} /><span className="mt-1 block">{from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`}</span></label>
        <button type="button" className="secondary-button !px-2" aria-label="Sonraki dönem" onClick={() => move(1)}><ChevronRight size={18} /></button>
      </div> : null}
      {filters.scope === "range" ? <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="min-w-0 text-sm">Başlangıç tarihi<input className="input mt-1" type="date" value={filters.from} max={filters.to || undefined} onChange={event => change({ from: event.target.value })} /></label><label className="min-w-0 text-sm">Bitiş tarihi<input className="input mt-1" type="date" value={filters.to} min={filters.from || undefined} onChange={event => change({ to: event.target.value })} /></label></div> : null}
      {filtersOpen ? <div className="mt-4 grid gap-3 border-t border-[var(--theme-border)] pt-4 sm:grid-cols-2">
        <label className="text-sm">Oyuncu ara<input className="input mt-1" type="search" placeholder="İsim veya çift" value={filters.search} onChange={event => change({ search: event.target.value })} /></label>
        <label className="text-sm">Kategori<select className="input mt-1" value={filters.category} onChange={event => change({ category: event.target.value, group: "all" })}><option value="all">Tüm kategoriler</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        {groups ? <label className="text-sm">Grup<select className="input mt-1" value={filters.group} onChange={event => change({ group: event.target.value })}><option value="all">Tüm gruplar</option>{groupOptions.map(group => <option key={group} value={group}>Grup {group}</option>)}</select></label> : null}
        <label className="text-sm">Tarih sırası<select className="input mt-1" value={filters.sort} onChange={event => change({ sort: event.target.value as MatchFilters["sort"] })}><option value="newest">Yeniden eskiye</option><option value="oldest">Eskiden yeniye</option></select></label>
        <button type="button" className="secondary-button gap-2 sm:col-span-2" onClick={() => { change({ category: "all", group: "all", search: "", scope: "all", from: "", to: "", sort: "newest" }); }}><X size={16} /> Filtreleri temizle</button>
      </div> : null}
      <p role="status" className="mt-3 text-xs text-[var(--theme-muted)]">{filtered.length} oynanmış maç{filtered.length !== matches.length ? ` / ${matches.length} maç` : ""}</p>
    </div>
    {filtered.length === 0 ? <p className={`${box} text-sm text-[var(--theme-muted)]`}>{matches.length ? "Bu filtrelerde maç bulunmuyor." : "Henüz oynanmış maç bulunmuyor. Kaydedilen sonuçlar burada tarihe göre görünecek."}</p> : null}
    {[...grouped].map(([day, items]) => <section key={day || "undated"} className="min-w-0 space-y-3" aria-label={dayLabel(day)}>
      <h3 className="text-sm font-bold">{dayLabel(day)}</h3>
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">{items.map(match => <article key={match.id} className={box}>
        <p className="mb-2 text-xs text-[var(--theme-muted)]">{match.categoryName}{match.groupNumber ? ` · Grup ${match.groupNumber}` : ""}{match.playedAt ? ` · ${new Intl.DateTimeFormat("tr-TR", { timeStyle: "short", timeZone: "Europe/Istanbul" }).format(new Date(match.playedAt))}` : ""}{match.dateLabel ? ` · ${match.dateLabel}` : ""}</p>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm font-semibold"><p className="break-words">{match.player1}</p><span className="text-xs text-[var(--theme-muted)]">—</span><p className="break-words text-right">{match.player2}</p></div>
        <p className="mt-3 text-sm font-bold">{match.score}</p><p className="mt-1 break-words text-xs text-[var(--theme-muted)]">Kazanan: {match.winner}{match.venue ? ` · ${match.venue}` : ""}</p>
      </article>)}</div>
    </section>)}
  </section>;
}
