import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { cn } from '../ui/utils';

type GroupHandler = (orderedIds: string[]) => void | Promise<void>;

type MultiDnDApi = {
  register: (groupId: string, ids: string[], onReorder: GroupHandler) => void;
  unregister: (groupId: string) => void;
};

const MultiDnDContext = createContext<MultiDnDApi | null>(null);

/** Un solo DndContext para varias listas (evita anidar módulos + temas). */
export function MultiSortableRoot({
  disabled,
  className,
  children,
}: {
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const groupsRef = useMemo(
    () => new Map<string, { ids: string[]; onReorder: GroupHandler }>(),
    []
  );
  const [allIds, setAllIds] = useState<string[]>([]);

  const refreshIds = useCallback(() => {
    const next: string[] = [];
    for (const g of groupsRef.values()) next.push(...g.ids);
    setAllIds(next);
  }, [groupsRef]);

  const api = useMemo<MultiDnDApi>(
    () => ({
      register(groupId, ids, onReorder) {
        groupsRef.set(groupId, { ids, onReorder });
        refreshIds();
      },
      unregister(groupId) {
        groupsRef.delete(groupId);
        refreshIds();
      },
    }),
    [groupsRef, refreshIds]
  );

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const handleDragEnd = async (event: DragEndEvent) => {
    if (disabled) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    for (const g of groupsRef.values()) {
      const oldIndex = g.ids.indexOf(activeId);
      const newIndex = g.ids.indexOf(overId);
      if (oldIndex < 0 || newIndex < 0) continue;
      const next = arrayMove(g.ids, oldIndex, newIndex);
      await g.onReorder(next);
      return;
    }
  };

  return (
    <MultiDnDContext.Provider value={api}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void handleDragEnd(e)}>
        <SortableContext items={allIds} strategy={verticalListSortingStrategy}>
          <div className={className}>{children}</div>
        </SortableContext>
      </DndContext>
    </MultiDnDContext.Provider>
  );
}

export function SortableGroup({
  groupId,
  ids,
  onReorder,
  className,
  children,
}: {
  groupId: string;
  ids: string[];
  onReorder: GroupHandler;
  className?: string;
  children: ReactNode;
}) {
  const api = useContext(MultiDnDContext);
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const idsKey = ids.join(',');
  useEffect(() => {
    if (!api) return;
    const handler: GroupHandler = (next) => onReorderRef.current(next);
    api.register(groupId, idsKey ? idsKey.split(',') : [], handler);
    return () => api.unregister(groupId);
  }, [api, groupId, idsKey]);
  return <div className={className}>{children}</div>;
}

export function SortableRow({
  id,
  disabled,
  className,
  children,
}: {
  id: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : undefined,
  };
  return (
    <div ref={setNodeRef} style={style} className={cn('flex items-start gap-1', className)}>
      {!disabled ? (
        <button
          type="button"
          className="mt-0.5 cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"
          aria-label="Arrastrar para reordenar"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      ) : null}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Lista simple con su propio DndContext (prácticas por postgrado). */
export function SortableList({
  ids,
  disabled,
  onReorder,
  className,
  children,
}: {
  ids: string[];
  disabled?: boolean;
  onReorder: (orderedIds: string[]) => void | Promise<void>;
  className?: string;
  children: ReactNode;
}) {
  const [localIds, setLocalIds] = useState(ids);
  useEffect(() => {
    setLocalIds(ids);
  }, [ids]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || disabled) return;
    const oldIndex = localIds.indexOf(String(active.id));
    const newIndex = localIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(localIds, oldIndex, newIndex);
    setLocalIds(next);
    try {
      await onReorder(next);
    } catch {
      setLocalIds(ids);
    }
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void handleDragEnd(e)}>
      <SortableContext items={localIds} strategy={verticalListSortingStrategy}>
        <div className={className}>{children}</div>
      </SortableContext>
    </DndContext>
  );
}
