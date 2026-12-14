"use client";

import dynamic from "next/dynamic";
import { isDefiligOpen, type DefiligCommand, type DefiligEntry, type DefiligSnapshot } from "@/lib/defilig";

const SortableStandings = dynamic(() => import("./sortable-standings"), {
  loading: () => <p className="py-3 text-sm" role="status">Sıralama yükleniyor…</p>,
});

type Props = {
  ladder: DefiligSnapshot["ladders"][number];
  challenges: DefiligSnapshot["challenges"];
  manager: boolean;
  managing: boolean;
  search: string;
  revision: number;
  busy: boolean;
  command: DefiligCommand;
};

export function DefiligStandings({ ladder, challenges, manager, managing, search, revision, busy, command }: Props) {
  const query = search.trim().toLocaleLowerCase("tr-TR");
  const entries = query
    ? ladder.entries.filter(entry => entry.display_name.toLocaleLowerCase("tr-TR").includes(query))
    : ladder.entries;
  const locked = challenges.some(match => match.ladder_id === ladder.id && isDefiligOpen(match.status));
  const filtered = entries.length !== ladder.entries.length;
  const editable = manager && managing && ladder.entries.length > 1;
  const label = `${ladder.name} sıralaması`;

  function renderEntry(entry: DefiligEntry, rank: number) {
    return <>
      <span className="w-7 shrink-0 text-right font-bold tabular-nums text-[var(--theme-defilig-text)]">{rank}.</span>
      <span className="min-w-0 flex-1 break-words">
        {entry.display_name}
        {entry.is_mine ? <strong className="ml-2 text-xs">Siz</strong> : null}
        {entry.unavailable ? (
          <span className="mt-1 block text-xs text-[var(--theme-defilig-text)]">İzinli / müsait değil</span>
        ) : manager && !entry.can_receive ? (
          <span className="mt-1 block text-xs text-[var(--theme-muted)]">Uygulama hesabı eşleştirilmemiş</span>
        ) : null}
      </span>
    </>;
  }

  if (editable && !locked && !filtered) {
    return <SortableStandings
      key={ladder.id}
      label={label}
      entries={entries}
      revision={revision}
      busy={busy}
      renderEntry={renderEntry}
      onSave={ids => command("reorder", { ladder_id: ladder.id, entry_ids: ids })}
    />;
  }

  return <div className="mt-4">
    {editable && (locked || filtered) ? (
      <p className="text-xs text-[var(--theme-muted)]">
        {locked ? "Sıralamayı değiştirmek için açık maç ve teklifleri sonuçlandırın." : "Sıralamayı değiştirmek için aramayı temizleyin."}
      </p>
    ) : null}
    <ol aria-label={label} className="divide-y divide-[var(--theme-border)]">
      {entries.map(entry => (
        <li key={entry.id} value={entry.rank} className="flex min-w-0 items-center gap-3 py-3 text-sm">
          {renderEntry(entry, entry.rank)}
        </li>
      ))}
    </ol>
    {!entries.length ? <p className="py-3 text-sm text-[var(--theme-muted)]">{query ? "Oyuncu bulunamadı." : "Bu kategoride henüz katılımcı yok."}</p> : null}
  </div>;
}
