import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type PointerActivationConstraint,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { useState, type KeyboardEventHandler, type ReactNode } from 'react';
import { COMMON_TEXT } from '../i18n/common-text';
import { useText } from '../i18n/text';
import { cn } from '../lib/class-name';

const LONG_PRESS_MS = 250;
const LONG_PRESS_TOLERANCE_PX = 5;
const DRAG_HANDLE_SELECTOR = '[data-drag-handle]';

const LONG_PRESS_CONSTRAINT: PointerActivationConstraint = { delay: LONG_PRESS_MS, tolerance: LONG_PRESS_TOLERANCE_PX };

/** The grip starts a drag at once; anywhere else on the row needs a long press so taps and scrolls still work. */
const ROW_DRAG_OPTIONS = {
  activationConstraint: LONG_PRESS_CONSTRAINT,
  bypassActivationConstraint: ({ event }: { event: Event }) => event.target instanceof Element && event.target.closest(DRAG_HANDLE_SELECTOR) !== null,
};

interface SortableListProps<T> {
  items: T[];
  getId: (item: T) => string;
  onReorder: (items: T[]) => void;
  renderItem: (item: T, index: number, dragHandle: ReactNode) => ReactNode;
}

/** Vertical list reordered by its drag handle or by long-pressing a row; a plain tap still opens the row. */
export function SortableList<T>({ items, getId, onReorder, renderItem }: SortableListProps<T>) {
  const sensors = useSensors(
    // NOTE: Touch needs TouchSensor, not PointerSensor: only it can cancel native scrolling after a long press.
    useSensor(MouseSensor, ROW_DRAG_OPTIONS),
    useSensor(TouchSensor, ROW_DRAG_OPTIONS),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // NOTE: dnd-kit drops its transforms on the drop frame, but query caches publish the new order a tick later;
  // showing our own drop order until `items` changes keeps rows from snapping back for one frame.
  const [droppedOrder, setDroppedOrder] = useState<{ source: T[]; order: T[] } | null>(null);
  const shownItems = droppedOrder?.source === items ? droppedOrder.order : items;
  const ids = shownItems.map(getId);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const order = arrayMove(shownItems, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    setDroppedOrder({ source: items, order });
    onReorder(order);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="space-y-2">
          {shownItems.map((item, index) => (
            <SortableRow key={ids[index]} id={ids[index]!}>
              {handle => renderItem(item, index, handle)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

/** Card frame for a `SortableList` row: drag handle first, then the row's own content. */
export function SortableRowCard({ dragHandle, children }: { dragHandle: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-panel border border-border bg-surface py-2.5 pl-1 pr-1.5 transition-colors hover:border-score/30">
      {dragHandle}
      {children}
    </div>
  );
}

function SortableRow({ id, children }: { id: string; children: (dragHandle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const text = useText(COMMON_TEXT);
  // Keyboard drag stays on the handle so Enter on the row's own buttons keeps its meaning.
  const { onKeyDown, ...pressListeners } = listeners ?? {};
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      onKeyDown={onKeyDown as KeyboardEventHandler | undefined}
      data-drag-handle
      aria-label={text.dragToReorder}
      className="relative flex h-10 w-7 touch-none cursor-grab items-center justify-center rounded-tag text-fg-subtle hover:bg-muted active:cursor-grabbing"
    >
      <GripVertical className="size-4" />
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      {...pressListeners}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('relative select-none [-webkit-touch-callout:none]', isDragging && 'z-10 opacity-90 [&>*]:shadow-float')}
    >
      {children(handle)}
    </li>
  );
}
