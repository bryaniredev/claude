import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Check, ChevronLeft, ChevronRight, GripVertical, Star, ListChecks, Inbox, CircleDot, CheckCircle2, Layers, FolderKanban } from 'lucide-react';
import ConvertToProjectSheet from './ConvertToProjectSheet';
import { useGTDStore } from '../store/gtdStore';
import { useDailyStore, DAILY_LIMIT } from '../store/dailyStore';
import { useWeekStore, weekState, WEEK_TOP_LIMIT } from '../store/weekStore';
import { useToday } from '../hooks/useNow';
import { buildBoard, moveCard, COLUMNS, DONE_WINDOW_DAYS, type Card, type Column } from '../lib/kanban';
import { prettyDay } from '../lib/dates';
import type { GTDItem } from '../types';

const META: Record<Column, { title: string; hint: string; icon: typeof Inbox; dot: string; ring: string; head: string }> = {
  backlog: { title: 'Backlog', hint: 'Every Next Action', icon: Layers, dot: 'bg-gray-400', ring: 'ring-gray-300', head: 'text-gray-700' },
  ready: { title: 'Ready', hint: 'Could start right now', icon: CircleDot, dot: 'bg-teal-500', ring: 'ring-teal-300', head: 'text-teal-700' },
  progress: { title: 'In Progress', hint: `Today's GTD Ivy Lee · max ${DAILY_LIMIT}`, icon: ListChecks, dot: 'bg-blue-600', ring: 'ring-blue-300', head: 'text-blue-700' },
  done: { title: 'Done', hint: `Last ${DONE_WINDOW_DAYS} days`, icon: CheckCircle2, dot: 'bg-green-500', ring: 'ring-green-300', head: 'text-green-700' },
};

/** Short labels for the move buttons — In Progress is today's list. */
const MOVE_LABEL: Record<Column, string> = { backlog: 'Backlog', ready: 'Ready', progress: 'Today', done: 'Done' };

// Pointer position decides the column; fall back to overlap for keyboard/edge cases.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export default function KanbanBoard({ filter }: { filter?: (item: GTDItem) => boolean }) {
  const today = useToday();
  const gtdItems = useGTDStore((s) => s.items);
  const projects = useGTDStore((s) => s.projects);
  const daily = useDailyStore((s) => s.items);
  const plans = useWeekStore((s) => s.plans);
  const toggleTopTask = useWeekStore((s) => s.toggleTopTask);
  const [dragging, setDragging] = useState<Card | null>(null);
  const [toast, setToast] = useState('');
  const [converting, setConverting] = useState<GTDItem | null>(null);
  const columnRefs = useRef<Partial<Record<Column, HTMLDivElement | null>>>({});

  const board = useMemo(() => buildBoard(gtdItems, daily, today), [gtdItems, daily, today]);
  const week = weekState(plans, today);
  const topIds = week.status === 'active' ? week.plan?.topTaskIds ?? [] : [];

  // Filters (context / energy) narrow the planning columns, never today's list or the done list.
  const visible = (col: Column) =>
    filter && (col === 'backlog' || col === 'ready')
      ? board.columns[col].filter((c) => !c.gtd || filter(c.gtd))
      : board.columns[col];

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } })
  );

  function flash(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3000);
  }

  function move(card: Card, to: Column) {
    const result = moveCard(card, to, today);
    if (!result.ok) flash(result.reason);
  }

  function star(card: Card) {
    if (!card.gtd) return;
    if (!toggleTopTask(today, card.gtd.id)) flash(`You already have ${WEEK_TOP_LIMIT} top tasks this week — un-star one first.`);
  }

  function jump(col: Column) {
    columnRefs.current[col]?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  }

  function onDragStart({ active }: DragStartEvent) {
    setDragging((active.data.current as { card: Card }).card);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    if (!over) return;
    move((active.data.current as { card: Card }).card, over.id as Column);
  }

  const projectTitle = (id?: string) => projects.find((p) => p.id === id)?.title;

  return (
    <div className="relative">
      {/* Jump bar — on a phone only one column fits, so this is how you get around */}
      <div className="grid grid-cols-4 gap-1 mb-3 lg:hidden">
        {COLUMNS.map((col) => {
          const m = META[col];
          return (
            <button
              key={col}
              onClick={() => jump(col)}
              className="h-11 rounded-xl bg-white border border-gray-200 active:bg-gray-50 flex flex-col items-center justify-center"
            >
              <span className={`text-[11px] font-semibold leading-tight ${m.head}`}>{m.title}</span>
              <span className="text-[11px] text-gray-500 leading-tight">
                {col === 'progress' ? `${board.columns.progress.length} · ${board.slotsUsed}/${DAILY_LIMIT}` : visible(col).length}
              </span>
            </button>
          );
        })}
      </div>

      <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-4 lg:mx-0 lg:px-0 lg:grid lg:grid-cols-4 lg:overflow-visible"
          style={{ scrollPaddingLeft: 16 }}
        >
          {COLUMNS.map((col) => (
            <ColumnView
              key={col}
              col={col}
              cards={visible(col)}
              setRef={(el) => (columnRefs.current[col] = el)}
              header={
                col === 'progress' ? (
                  <div className="flex items-center gap-2 mt-1.5">
                    <div className="flex gap-0.5" aria-label={`${board.slotsUsed} of ${DAILY_LIMIT} slots used today`}>
                      {Array.from({ length: DAILY_LIMIT }).map((_, i) => (
                        <span key={i} className={`w-3 h-1.5 rounded-full ${i < board.slotsUsed ? 'bg-blue-600' : 'bg-blue-100'}`} />
                      ))}
                    </div>
                    <span className="text-[11px] text-gray-500">{board.slotsLeft ? `${board.slotsLeft} left today` : 'full today'}</span>
                    <Link to="/gtd-ivy-lee" className="ml-auto text-[11px] font-semibold text-blue-600">
                      Open →
                    </Link>
                  </div>
                ) : null
              }
              renderCard={(card) => (
                <CardView
                  key={card.key}
                  card={card}
                  starred={Boolean(card.gtd && topIds.includes(card.gtd.id))}
                  project={projectTitle(card.gtd?.projectId)}
                  progressFull={board.slotsLeft === 0}
                  onMove={(to) => move(card, to)}
                  onStar={() => star(card)}
                  onProject={() => card.gtd && setConverting(card.gtd)}
                />
              )}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={{ duration: 160, easing: 'ease' }}>
          {dragging && (
            <div className="rounded-xl bg-white border border-blue-300 shadow-2xl px-3 py-2.5 w-[260px]">
              <p className="text-sm font-medium text-gray-900">{dragging.title}</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <p className="text-xs text-gray-400 mt-1">
        Drag a card by its handle (press and hold on a phone), or use the arrows. Moving into <b>In Progress</b> adds it to
        today's GTD Ivy Lee list; ★ marks one of this week's top {WEEK_TOP_LIMIT}.
      </p>

      {converting && (
        <ConvertToProjectSheet
          item={converting}
          onClose={() => setConverting(null)}
          onDone={(name) => flash(`Filed under project “${name}”`)}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 inset-x-4 z-50 mx-auto max-w-sm rounded-xl bg-gray-900 text-white text-sm px-4 py-3 shadow-xl text-center" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function ColumnView({
  col,
  cards,
  header,
  renderCard,
  setRef,
}: {
  col: Column;
  cards: Card[];
  header: React.ReactNode;
  renderCard: (card: Card) => React.ReactNode;
  setRef: (el: HTMLDivElement | null) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col });
  const m = META[col];
  const Icon = m.icon;
  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        setRef(el);
      }}
      className={`snap-start shrink-0 w-[85%] max-w-[340px] lg:w-auto lg:max-w-none flex flex-col rounded-2xl bg-gray-100/80 p-2 transition-shadow ${
        isOver ? `ring-2 ${m.ring} bg-white` : ''
      }`}
    >
      <div className="px-1.5 pt-1 pb-2">
        <div className="flex items-center gap-1.5">
          <Icon size={15} className={m.head} />
          <h3 className={`text-sm font-bold ${m.head}`}>{m.title}</h3>
          <span className="badge bg-white text-gray-600 font-semibold">{cards.length}</span>
        </div>
        <p className="text-[11px] text-gray-500 mt-0.5">{m.hint}</p>
        {header}
      </div>
      <div className="flex-1 space-y-2 min-h-[120px]">
        {cards.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-8 px-2 border border-dashed border-gray-300 rounded-xl">
            {col === 'backlog' && 'No Next Actions — clarify your Inbox.'}
            {col === 'ready' && 'Move things here once they can be started.'}
            {col === 'progress' && 'Nothing on today’s list yet.'}
            {col === 'done' && 'Finished items land here.'}
          </p>
        ) : (
          cards.map(renderCard)
        )}
      </div>
    </div>
  );
}

function CardView({
  card,
  starred,
  project,
  progressFull,
  onMove,
  onStar,
  onProject,
}: {
  card: Card;
  starred: boolean;
  project?: string;
  progressFull: boolean;
  onMove: (to: Column) => void;
  onStar: () => void;
  onProject: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.key, data: { card } });
  const idx = COLUMNS.indexOf(card.column);
  const prev = COLUMNS[idx - 1];
  const next = COLUMNS[idx + 1];
  const isDone = card.column === 'done';
  const nextBlocked = next === 'progress' && progressFull;
  const carried = card.daily && card.column === 'progress' && card.daily.firstPlannedDate < card.daily.date;

  return (
    <div
      ref={setNodeRef}
      className={`rounded-xl bg-white border shadow-sm ${starred ? 'border-amber-300' : 'border-gray-200'} ${isDragging ? 'opacity-30' : ''}`}
    >
      <div className="flex items-start gap-1 p-2 pb-1">
        <button
          {...attributes}
          {...listeners}
          className="touch-none w-7 h-8 -ml-0.5 flex items-center justify-center rounded-md text-gray-300 active:bg-gray-100 shrink-0"
          aria-label={`Drag “${card.title}” to another column`}
        >
          <GripVertical size={16} />
        </button>
        <div className="flex-1 min-w-0 pt-1">
          {card.column === 'progress' && card.daily ? (
            <Link to={`/gtd-ivy-lee?open=${card.daily.id}`} className="text-sm font-medium text-gray-900 leading-snug hover:underline">
              {card.title}
            </Link>
          ) : (
            <p className={`text-sm leading-snug ${isDone ? 'line-through text-gray-400' : 'font-medium text-gray-900'}`}>{card.title}</p>
          )}
          <div className="flex flex-wrap gap-1 mt-1">
            {starred && (
              <span className="badge bg-amber-100 text-amber-700 gap-0.5">
                <Star size={10} fill="currentColor" /> Week top 3
              </span>
            )}
            {card.plannedFor && <span className="badge bg-blue-50 text-blue-600">{prettyDay(card.plannedFor)}</span>}
            {carried && <span className="badge bg-orange-50 text-orange-600">Carried over</span>}
            {card.daily?.trackerId && <span className="badge bg-teal-50 text-teal-700">Ongoing session</span>}
            {project && <span className="badge bg-purple-50 text-purple-600 max-w-[150px] truncate">{project}</span>}
            {card.gtd?.context && !isDone && <span className="badge bg-gray-100 text-gray-500">{card.gtd.context}</span>}
            {card.gtd?.timeEstimate && !isDone && <span className="badge bg-gray-100 text-gray-500">{card.gtd.timeEstimate}m</span>}
          </div>
        </div>
        {card.gtd && !isDone && (
          <button
            onClick={onStar}
            className={`w-8 h-8 flex items-center justify-center rounded-lg shrink-0 ${starred ? 'text-amber-500' : 'text-gray-300 active:text-amber-400'}`}
            aria-label={starred ? 'Remove from this week’s top 3' : 'Make it one of this week’s top 3'}
            aria-pressed={starred}
          >
            <Star size={16} fill={starred ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 px-2 pb-2">
        {prev ? (
          <button
            onClick={() => onMove(prev)}
            className="h-9 px-2 rounded-lg bg-gray-50 text-gray-600 text-xs font-medium flex items-center gap-0.5 whitespace-nowrap active:bg-gray-100"
            aria-label={`Move to ${META[prev].title}`}
          >
            <ChevronLeft size={14} /> {MOVE_LABEL[prev]}
          </button>
        ) : (
          <span />
        )}
        <span className="flex-1" />
        {card.gtd && !isDone && (
          <button
            onClick={onProject}
            className="w-9 h-9 rounded-lg text-purple-500 bg-purple-50 flex items-center justify-center active:bg-purple-100"
            aria-label="Turn into a project"
            title="It's really a project"
          >
            <FolderKanban size={15} />
          </button>
        )}
        {!isDone && next !== 'done' && (
          <button
            onClick={() => onMove('done')}
            className="w-9 h-9 rounded-lg text-green-600 bg-green-50 flex items-center justify-center active:bg-green-100"
            aria-label="Mark done"
          >
            <Check size={16} strokeWidth={2.5} />
          </button>
        )}
        {next && (
          <button
            onClick={() => onMove(next)}
            disabled={nextBlocked}
            className={`h-9 px-2 rounded-lg text-xs font-semibold flex items-center gap-0.5 whitespace-nowrap ${
              nextBlocked ? 'bg-gray-50 text-gray-300' : next === 'done' ? 'bg-green-50 text-green-700 active:bg-green-100' : 'bg-blue-50 text-blue-700 active:bg-blue-100'
            }`}
            title={nextBlocked ? `Today's list is full (${DAILY_LIMIT})` : undefined}
            aria-label={`Move to ${META[next].title}`}
          >
            {next === 'done' ? <Check size={14} /> : null} {MOVE_LABEL[next]} {next !== 'done' && <ChevronRight size={14} />}
          </button>
        )}
      </div>
    </div>
  );
}
