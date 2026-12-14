"use client";

import { useRef, type KeyboardEvent } from "react";

type CompetitionCategoryTabsProps = {
  categories: { id: string; name: string; count: number }[];
  value: string;
  onChange: (id: string) => void;
  color: string;
};

export function CompetitionCategoryTabs({ categories, value, onChange, color }: CompetitionCategoryTabsProps) {
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, categories.findIndex(category => category.id === value));
  if (!categories.length) return null;

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = categories.length;
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index + count - 1) % count; break;
      case "ArrowRight": next = (index + 1) % count; break;
      case "Home": next = 0; break;
      case "End": next = count - 1; break;
      default: return;
    }
    event.preventDefault();
    tabs.current[next]?.focus();
    if (next !== selectedIndex) onChange(categories[next].id);
  }

  return (
    <div role="tablist" aria-label="Kategori" className="flex flex-wrap gap-1 rounded-lg bg-[var(--theme-muted-surface)] p-1">
      {categories.map(({ id, name, count }, index) => {
        const selected = index === selectedIndex;
        // Keep the two singles together above the three doubles on small screens.
        const halfRow = categories.length === 4 || (categories.length === 5 && index < 2);
        return (
          <button
            key={id}
            ref={button => { tabs.current[index] = button; }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => { if (!selected) onChange(id); }}
            onKeyDown={event => navigate(event, index)}
            className={`flex min-h-11 min-w-0 grow items-center justify-center gap-1 rounded-md px-1 py-1.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--theme-text)] md:basis-0 ${halfRow ? "basis-2/5" : "basis-1/4"} ${selected ? "text-white shadow-sm" : "hover:bg-[var(--theme-surface)]"}`}
            style={selected ? { backgroundColor: color } : undefined}
          >
            <span className="min-w-0 break-words text-xs font-semibold leading-tight md:text-sm">{name}</span>
            <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums ${selected ? "bg-black/15" : "bg-[var(--theme-surface)] text-[var(--theme-muted)]"}`}>
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
