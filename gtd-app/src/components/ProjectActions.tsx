import { useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, ChevronDown, ChevronUp, GripVertical, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useGTDStore, projectSequence } from '../store/gtdStore';
import { useDailyStore } from '../store/dailyStore';
import { completeNextAction, deleteNextAction, renameNextAction, reopenNextAction } from '../lib/tasks';
import type { GTDItem } from '../types';

/**
 * A project's steps, in the order they need doing. Only step 1 is a live Next
 * Action; the rest stay queued until the ones above them are done.
 */
export default function ProjectActions({ projectId }: { projectId: string }) {
  const items = useGTDStore((s) => s.items);
  const { addProjectAction, reorderProjectActions } = useGTDStore();
  const daily = useDailyStore((s) => s.items);
  const steps = projectSequence(items, projectId);
  const done = items
    .filter((i) => i.projectId === projectId && i.status === 'done')
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  const elsewhere = items.filter((i) => i.projectId === projectId && (i.status === 'waiting-for' || i.status === 'someday-maybe'));
  const planned = new Set(daily.filter((d) => d.status === 'active').map((d) => d.gtdItemId));

  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = steps.map((s) => s.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    reorderProjectActions(projectId, arrayMove(ids, from, to));
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    addProjectAction(projectId, draft.trim());
    setDraft('');
  }

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <div className="flex items-baseline justify-between mb-1.5">
        <p className="text-xs font-semibold text-gray-500">Steps, in order</p>
        {steps.length > 1 && <p className="text-[11px] text-gray-400">Drag ⋮⋮ to reorder</p>}
      </div>

      {steps.length === 0 ? (
        <p className="text-xs text-amber-700 mb-2">No next action — a project without one is stalled. What's the very next step?</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={steps.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="space-y-1.5">
              {steps.map((step, n) => (
                <StepRow
                  key={step.id}
                  step={step}
                  index={n}
                  onToday={planned.has(step.id)}
                  editing={editingId === step.id}
                  onEdit={() => setEditingId(step.id)}
                  onDoneEditing={() => setEditingId(null)}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}

      <form onSubmit={add} className="flex gap-2 mt-2">
        <input
          className="input h-10 text-sm"
          placeholder={steps.length ? `Add step ${steps.length + 1}…` : 'Add the very next step…'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="New project step"
        />
        <button type="submit" className="btn-primary h-10 px-3" disabled={!draft.trim()} aria-label="Add step">
          <Plus size={16} />
        </button>
      </form>
      {steps.length > 1 && (
        <p className="text-[11px] text-gray-400 mt-1.5">
          Only step 1 shows in Next Actions. Finish it and step 2 takes its place.
        </p>
      )}

      {elsewhere.length > 0 && (
        <div className="mt-3 space-y-1">
          {elsewhere.map((i) => (
            <p key={i.id} className="text-xs text-gray-500 bg-white rounded-lg px-3 py-2 border border-gray-200">
              {i.status === 'waiting-for' ? '⏳ Waiting for' : '💭 Someday'}: {i.title}
            </p>
          ))}
        </div>
      )}

      {done.length > 0 && (
        <div className="mt-3">
          <button className="text-xs text-gray-400 flex items-center gap-1" onClick={() => setShowDone((v) => !v)}>
            {done.length} done {showDone ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {showDone && (
            <ul className="mt-1.5 space-y-1">
              {done.map((i) => (
                <li key={i.id} className="flex items-center gap-2 text-xs bg-white/60 rounded-lg px-3 py-2 border border-gray-100">
                  <Check size={13} className="text-green-500 shrink-0" />
                  <span className="flex-1 line-through text-gray-400">{i.title}</span>
                  <button
                    className="w-8 h-8 -my-1 flex items-center justify-center rounded-lg text-gray-400 active:bg-gray-100"
                    onClick={() => reopenNextAction(i.id)}
                    aria-label={`Bring back “${i.title}”`}
                    title="Not done after all — put it back in the sequence"
                  >
                    <RotateCcw size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function StepRow({
  step,
  index,
  onToday,
  editing,
  onEdit,
  onDoneEditing,
}: {
  step: GTDItem;
  index: number;
  onToday: boolean;
  editing: boolean;
  onEdit: () => void;
  onDoneEditing: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id });
  const [title, setTitle] = useState(step.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isNext = index === 0;

  function save() {
    if (title.trim() && title.trim() !== step.title) renameNextAction(step.id, title);
    else setTitle(step.title);
    onDoneEditing();
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-1.5 bg-white rounded-xl pl-1 pr-1.5 py-1.5 border ${
        isNext ? 'border-green-300' : 'border-gray-200'
      } ${isDragging ? 'shadow-xl relative z-10 border-purple-300' : ''}`}
    >
      <button
        className="touch-none w-7 h-9 flex items-center justify-center rounded-lg text-gray-300 active:bg-gray-100 shrink-0"
        {...attributes}
        {...listeners}
        aria-label={`Drag “${step.title}” to reorder`}
      >
        <GripVertical size={16} />
      </button>
      <span
        className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
          isNext ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-500'
        }`}
      >
        {index + 1}
      </span>

      {editing ? (
        <input
          className="input h-9 py-1 text-sm flex-1"
          value={title}
          autoFocus
          aria-label="Step title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') {
              setTitle(step.title);
              onDoneEditing();
            }
          }}
        />
      ) : (
        <button
          onClick={() => {
            setTitle(step.title);
            onEdit();
          }}
          className="flex-1 min-w-0 text-left py-1"
          title="Tap to edit"
        >
          <span className={`block text-sm leading-snug ${isNext ? 'text-gray-900 font-medium' : 'text-gray-600'}`}>{step.title}</span>
          <span className="flex flex-wrap gap-1 mt-0.5">
            {isNext ? (
              <span className="badge bg-green-50 text-green-700 px-1.5 py-0 text-[10px]">In Next Actions</span>
            ) : (
              <span className="badge bg-gray-100 text-gray-500 px-1.5 py-0 text-[10px]">Queued</span>
            )}
            {onToday && <span className="badge bg-blue-50 text-blue-600 px-1.5 py-0 text-[10px]">On today's list</span>}
            {step.context && <span className="badge bg-gray-100 text-gray-500 px-1.5 py-0 text-[10px]">{step.context}</span>}
          </span>
        </button>
      )}

      {!editing &&
        (confirmDelete ? (
          <>
            <button className="h-8 px-2 rounded-lg text-[11px] text-gray-500" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
            <button className="h-8 px-2 rounded-lg text-[11px] font-semibold bg-red-50 text-red-600" onClick={() => deleteNextAction(step.id)}>
              Delete
            </button>
          </>
        ) : (
          <>
            <button
              className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-300 active:text-red-500 shrink-0"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete “${step.title}”`}
            >
              <Trash2 size={14} />
            </button>
            <button
              className="w-8 h-8 flex items-center justify-center rounded-lg bg-green-50 text-green-600 active:bg-green-100 shrink-0"
              onClick={() => completeNextAction(step.id)}
              aria-label={`Mark “${step.title}” done`}
            >
              <Check size={15} strokeWidth={2.5} />
            </button>
          </>
        ))}
    </li>
  );
}
