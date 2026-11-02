"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function CompetitionTabs({ value, onChange, color }: {
  value: "standings" | "matches"; onChange: (value: "standings" | "matches") => void; color: string;
}) {
  return <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-1" aria-label="Görünüm">
    {([["standings", "Sıralama"], ["matches", "Maçlar"]] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={value === key}
      className="min-h-11 rounded-md px-3 text-sm font-bold transition hover:opacity-90"
      style={value === key ? { backgroundColor: color, color: "white" } : undefined} onClick={() => onChange(key)}>{label}</button>)}
  </div>;
}

export function CompetitionDialog({ title, onClose, children, busy = false }: {
  title: string; onClose: () => void; children: ReactNode; busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { element?.close(); document.body.style.overflow = previous; };
  }, []);
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}
    className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-2xl overflow-y-auto rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface)] p-0 text-[var(--theme-text)] shadow-xl backdrop:bg-black/50">
    <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--theme-border)] bg-[var(--theme-surface)] px-4 py-3">
      <h3 className="text-lg font-bold">{title}</h3>
      <button type="button" aria-label="Paneli kapat" onClick={onClose} disabled={busy} className="secondary-button !min-h-10 !px-2"><X aria-hidden="true" size={20} /></button>
    </div>
    <div className="min-w-0 space-y-4 p-4">{children}</div>
  </dialog>;
}
