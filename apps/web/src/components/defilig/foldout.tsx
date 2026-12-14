import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function DefiligFoldout({ title, icon: Icon, pending = 0, children }: {
  title: string;
  icon: LucideIcon;
  pending?: number;
  children: ReactNode;
}) {
  return (
    <details className="group/section min-w-0 rounded-md border border-[var(--theme-border)] bg-[var(--theme-surface)]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 p-3 sm:p-4 [&::-webkit-details-marker]:hidden">
        <Icon aria-hidden="true" size={20} className="shrink-0" />
        <span className="flex-1 text-base font-semibold sm:text-xl">{title}</span>
        {pending > 0 ? (
          <span className="rounded-full bg-[var(--theme-warning-bg)] px-2 py-1 text-xs font-semibold text-[var(--theme-warning-text)]">
            {pending} başvuru
          </span>
        ) : null}
        <ChevronRight aria-hidden="true" size={18} className="shrink-0 transition-transform group-open/section:rotate-90" />
      </summary>
      <div className="min-w-0 border-t border-[var(--theme-border)]">{children}</div>
    </details>
  );
}
