import { useRef, useState, type ReactNode } from "react";
import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors,
  type DragEndEvent, type UniqueIdentifier,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { DefiligEntry } from "@/lib/defilig";

type Props = {
  label: string;
  entries: DefiligEntry[];
  revision: number;
  busy: boolean;
  renderEntry: (entry: DefiligEntry, rank: number) => ReactNode;
  onSave: (ids: string[]) => Promise<boolean>;
};

const modifiers = [restrictToVerticalAxis, restrictToParentElement];
const screenReaderInstructions = {
  draggable: "Taşımak için boşluk tuşuna basın. Yukarı ve aşağı oklarıyla yer seçin. Bırakmak için boşluk, vazgeçmek için Escape tuşuna basın.",
};

function SortableRow({ entry, busy, children }: { entry: DefiligEntry; busy: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: entry.id, disabled: busy });
  return (
    <li ref={setNodeRef}
      className={`relative flex min-w-0 items-center gap-3 py-2 text-sm ${isDragging ? "z-10 rounded-md bg-[var(--theme-panel)] shadow-lg ring-2 ring-[#2563eb]" : ""}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {children}
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-roledescription="Sürükleme tutamacı"
        aria-label={`${entry.display_name} sırasını değiştir`}
        title="Sıralamak için sürükleyin"
        className="flex size-11 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-[var(--theme-muted)] select-none hover:bg-[var(--theme-muted-surface)] focus-visible:outline-2 focus-visible:outline-[#2563eb] active:cursor-grabbing aria-disabled:cursor-wait aria-disabled:opacity-40"
      >
        <GripVertical aria-hidden="true" size={21} />
      </button>
    </li>
  );
}

export default function SortableStandings({ label, entries, revision, busy, renderEntry, onSave }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const startRevision = useRef(revision);
  const [pending, setPending] = useState<DefiligEntry[] | null>(null);
  const [feedback, setFeedback] = useState("");
  const rows = pending ?? entries;
  const find = (id: UniqueIdentifier) => entries.find(entry => entry.id === id);

  async function drop({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id || busy || pending) return;
    // A background refresh may have replaced the order during a long drag.
    if (startRevision.current !== revision) {
      setFeedback("Liste güncellendi. Lütfen yeniden sürükleyin.");
      return;
    }
    const from = entries.findIndex(entry => entry.id === active.id);
    const to = entries.findIndex(entry => entry.id === over.id);
    if (from < 0 || to < 0) return;
    const next = arrayMove(entries, from, to);
    setPending(next);
    try {
      const saved = await onSave(next.map(entry => entry.id));
      setFeedback(saved ? `${next[to].display_name} artık ${to + 1}. sırada.` : "Sıralama kaydedilemedi. Lütfen yeniden deneyin.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="mt-4">
      <p role="status" className="mb-1 text-xs text-[var(--theme-muted)]">
        {pending ? "Sıralama kaydediliyor…" : feedback || "Sıralamayı değiştirmek için sağdaki tutamacı sürükleyin."}
      </p>
      <DndContext
        sensors={sensors}
        modifiers={modifiers}
        collisionDetection={closestCenter}
        onDragStart={() => { startRevision.current = revision; setFeedback(""); }}
        onDragEnd={drop}
        accessibility={{
          screenReaderInstructions,
          announcements: {
            onDragStart: ({ active }) => `${find(active.id)?.display_name} seçildi.`,
            onDragOver: ({ over }) => over ? `${find(over.id)?.rank}. sıra` : undefined,
            onDragEnd: () => "Taşıma bitti.",
            onDragCancel: () => "Taşıma iptal edildi.",
          },
        }}
      >
        <SortableContext items={rows} strategy={verticalListSortingStrategy}>
          <ol aria-label={label} aria-busy={Boolean(pending)} className="divide-y divide-[var(--theme-border)]">
            {rows.map((entry, index) => (
              <SortableRow key={entry.id} entry={entry} busy={busy || Boolean(pending)}>
                {renderEntry(entry, index + 1)}
              </SortableRow>
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </div>
  );
}
