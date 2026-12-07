import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Target, Star, Check, Plus, X, Search, Pencil, CalendarClock, ChevronRight } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import BottomSheet from './BottomSheet';
import { useGTDStore } from '../store/gtdStore';
import { useWeekStore, WEEK_TOP_LIMIT, type WeekDraft, type WeekState } from '../store/weekStore';
import { useToday } from '../hooks/useNow';
import { useTaskState, useWeek, useWeekDraftStart, type TaskState } from '../hooks/useWeek';
import { dayIsFull, planNextAction } from '../lib/tasks';

const TASK_BADGE: Record<TaskState, { label: string; cls: string }> = {
  done: { label: 'Done', cls: 'bg-green-100 text-green-700' },
  progress: { label: 'In progress', cls: 'bg-blue-100 text-blue-700' },
  planned: { label: 'Planned', cls: 'bg-blue-50 text-blue-600' },
  ready: { label: 'Ready', cls: 'bg-teal-50 text-teal-700' },
  backlog: { label: 'Backlog', cls: 'bg-gray-100 text-gray-500' },
  elsewhere: { label: 'Moved', cls: 'bg-amber-50 text-amber-700' },
  missing: { label: 'Deleted', cls: 'bg-gray-100 text-gray-400' },
};

function dueLabel(state: WeekState): string {
  if (!state.plan) return '';
  const day = format(parseISO(state.plan.dueDate), 'EEE MMM d');
  if (state.daysLeft > 1) return `${state.daysLeft} days left · due ${day}`;
  if (state.daysLeft === 1) return `1 day left · due ${day}`;
  if (state.daysLeft === 0) return 'Due today';
  return `Ended ${day}`;
}

// ─── Card ─────────────────────────────────────────────────────────────────────

/** This week's goal and top 3, with quick "+ Today" buttons. */
export function WeeklyFocusCard({ className = '' }: { className?: string }) {
  const week = useWeek();
  const [editing, setEditing] = useState<null | 'edit' | 'fresh'>(null);
  // Nothing set yet: one compact row, so it doesn't push the page down on a phone.
  if (!week.plan) {
    return (
      <>
        <button
          onClick={() => setEditing('fresh')}
          className={`w-full flex items-center gap-3 rounded-2xl border border-dashed border-amber-300 bg-amber-50/60 px-4 py-3 text-left active:bg-amber-50 ${className}`}
        >
          <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Target size={17} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-gray-900">Set this week's goal & top 3</span>
            <span className="block text-xs text-gray-500">What would make this week a win by this time next week?</span>
          </span>
          <ChevronRight size={16} className="text-amber-500 shrink-0" />
        </button>
        {editing && <WeeklyPlanSheet fresh onClose={() => setEditing(null)} />}
      </>
    );
  }
  return <WeeklyFocusDetails week={week} editing={editing} setEditing={setEditing} className={className} />;
}

function WeeklyFocusDetails({
  week,
  editing,
  setEditing,
  className,
}: {
  week: ReturnType<typeof useWeek>;
  editing: null | 'edit' | 'fresh';
  setEditing: (v: null | 'edit' | 'fresh') => void;
  className: string;
}) {
  // useTaskState subscribes to today's Ivy Lee list, so "+ Today" and the full check stay current.
  const taskState = useTaskState();
  const { status } = week;
  const plan = week.plan!;
  const tasks = plan.topTaskIds.map((id) => ({ id, ...taskState(id) }));
  const done = tasks.filter((t) => t.state === 'done').length;
  const full = dayIsFull(week.today);

  return (
    <div className={`rounded-2xl border border-amber-200 bg-gradient-to-b from-amber-50 to-white p-4 ${className}`}>
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <Target size={17} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            {status === 'due' ? 'Last week' : 'This week'}
          </p>
          <p className="text-[11px] text-gray-500">{dueLabel(week)}</p>
        </div>
        {status === 'active' && (
          <button
            onClick={() => setEditing('edit')}
            className="h-9 px-3 rounded-lg text-xs font-semibold text-amber-700 bg-amber-100/70 active:bg-amber-100 flex items-center gap-1"
          >
            <Pencil size={13} /> Edit
          </button>
        )}
      </div>

      <>
          <p className={`mt-2 text-base font-semibold leading-snug ${plan.goal ? 'text-gray-900' : 'text-gray-400 italic'}`}>
            {plan.goal || 'No goal written yet'}
          </p>

          <ol className="mt-3 space-y-1.5">
            {tasks.map((t, i) => (
              <li key={t.id} className="flex items-center gap-2 rounded-xl bg-white border border-amber-100 px-2.5 py-2">
                <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs font-bold flex items-center justify-center shrink-0">
                  {t.state === 'done' ? <Check size={13} strokeWidth={3} /> : i + 1}
                </span>
                <span className={`flex-1 min-w-0 text-sm leading-snug ${t.state === 'done' ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                  {t.item?.title ?? 'Removed task'}
                </span>
                {status === 'active' && (t.state === 'ready' || t.state === 'backlog') ? (
                  <button
                    onClick={() => planNextAction(t.id, week.today)}
                    disabled={full}
                    className={`h-8 px-2 rounded-lg text-xs font-semibold flex items-center gap-0.5 shrink-0 ${
                      full ? 'bg-gray-50 text-gray-300' : 'bg-blue-50 text-blue-600 active:bg-blue-100'
                    }`}
                    title={full ? "Today's list is full" : "Add to today's GTD Ivy Lee list"}
                  >
                    <Plus size={13} /> Today
                  </button>
                ) : (
                  <span className={`badge shrink-0 ${TASK_BADGE[t.state].cls}`}>{TASK_BADGE[t.state].label}</span>
                )}
              </li>
            ))}
            {status === 'active' &&
              Array.from({ length: WEEK_TOP_LIMIT - tasks.length }).map((_, i) => (
                <li key={`empty-${i}`}>
                  <button
                    onClick={() => setEditing('edit')}
                    className="w-full flex items-center gap-2 rounded-xl border border-dashed border-amber-200 px-2.5 py-2 text-sm text-amber-700/70 active:bg-amber-50"
                  >
                    <span className="w-6 h-6 rounded-full border border-dashed border-amber-300 text-xs flex items-center justify-center">
                      {tasks.length + i + 1}
                    </span>
                    Pick a top task
                  </button>
                </li>
              ))}
          </ol>

          {tasks.length > 0 && (
            <div className="mt-3 flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-amber-100">
                <div className="h-1.5 rounded-full bg-amber-500 transition-all" style={{ width: `${(done / tasks.length) * 100}%` }} />
              </div>
              <span className="text-xs text-gray-500">
                {done}/{tasks.length} done
              </span>
            </div>
          )}

          {status === 'due' && (
            <button className="mt-3 w-full h-11 rounded-xl bg-amber-500 text-white font-semibold text-sm active:bg-amber-600" onClick={() => setEditing('fresh')}>
              Set this week's focus
            </button>
          )}
      </>

      {editing && <WeeklyPlanSheet fresh={editing === 'fresh'} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** One-line version for the Guide. */
export function WeeklyFocusStrip({ className = 'mb-4' }: { className?: string }) {
  const week = useWeek();
  const taskState = useTaskState();
  if (!week.plan || week.status !== 'active') return null;
  const ids = week.plan.topTaskIds;
  const done = ids.filter((id) => taskState(id).state === 'done').length;
  return (
    <Link
      to="/next-actions?view=board"
      className={`flex items-center gap-2 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-sm ${className}`}
    >
      <Target size={15} className="text-amber-600 shrink-0" />
      <span className="flex-1 min-w-0 truncate text-gray-800">{week.plan.goal || 'This week'}</span>
      <span className="text-xs text-amber-700 shrink-0">
        {done}/{ids.length} · {week.daysLeft}d left
      </span>
      <ChevronRight size={14} className="text-amber-400 shrink-0" />
    </Link>
  );
}

// ─── Editor ───────────────────────────────────────────────────────────────────

/** Controlled editor for a week's goal + top 3. Used by the sheet and the Weekly Review. */
export function WeeklyPlanEditor({ draft, onChange }: { draft: WeekDraft; onChange: (d: WeekDraft) => void }) {
  const items = useGTDStore((s) => s.items);
  const projects = useGTDStore((s) => s.projects);
  const taskState = useTaskState();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const full = draft.topTaskIds.length >= WEEK_TOP_LIMIT;

  const candidates = useMemo(
    () =>
      items
        .filter((i) => i.status === 'next-action' && !draft.topTaskIds.includes(i.id))
        .filter((i) => !query.trim() || i.title.toLowerCase().includes(query.trim().toLowerCase()))
        // Ready items and important ones first — they're the likeliest picks.
        .sort((a, b) => Number(Boolean(b.ready)) - Number(Boolean(a.ready)) || Number(Boolean(b.important)) - Number(Boolean(a.important)) || a.createdAt.localeCompare(b.createdAt))
        .slice(0, 30),
    [items, draft.topTaskIds, query]
  );

  function addId(id: string) {
    if (full) return;
    onChange({ ...draft, topTaskIds: [...draft.topTaskIds, id] });
    setQuery('');
    setAdding(false);
  }

  function createAndAdd() {
    const title = query.trim();
    if (!title || full) return;
    const gtd = useGTDStore.getState();
    const created = gtd.addItem(title);
    gtd.updateItem(created.id, { status: 'next-action', ready: true });
    addId(created.id);
  }

  const projectTitle = (id?: string) => projects.find((p) => p.id === id)?.title;

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold text-gray-800 mb-1">My overarching goal this week is…</label>
        <textarea
          className="textarea h-20 text-base"
          placeholder="e.g. Launch the new portfolio site"
          value={draft.goal}
          onChange={(e) => onChange({ ...draft, goal: e.target.value })}
        />
      </div>

      <div>
        <p className="text-sm font-semibold text-gray-800">Top {WEEK_TOP_LIMIT} tasks to finish by this time next week</p>
        <p className="text-xs text-gray-500 mb-2">They get a ★ on the board and are offered first when you pick today's six.</p>
        <ol className="space-y-1.5">
          {draft.topTaskIds.map((id, i) => {
            const { item, state } = taskState(id);
            return (
              <li key={id} className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-2.5 py-2">
                <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                <span className={`flex-1 min-w-0 text-sm ${state === 'done' ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                  {item?.title ?? 'Removed task'}
                </span>
                <button
                  onClick={() => onChange({ ...draft, topTaskIds: draft.topTaskIds.filter((x) => x !== id) })}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 active:bg-gray-100 shrink-0"
                  aria-label="Remove from top 3"
                >
                  <X size={15} />
                </button>
              </li>
            );
          })}
        </ol>

        {!full && !adding && (
          <button
            onClick={() => setAdding(true)}
            className="mt-2 w-full h-11 rounded-xl border border-dashed border-amber-300 text-sm font-semibold text-amber-700 flex items-center justify-center gap-1 active:bg-amber-50"
          >
            <Plus size={16} /> Add a top task ({draft.topTaskIds.length}/{WEEK_TOP_LIMIT})
          </button>
        )}

        {!full && adding && (
          <div className="mt-2 rounded-xl border border-gray-200 bg-gray-50 p-2">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  autoFocus
                  className="input pl-9 h-10 text-base"
                  placeholder="Search Next Actions or type a new one"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.trim() && candidates.length === 0) createAndAdd();
                  }}
                />
              </div>
              <button className="h-10 w-10 rounded-lg text-gray-400 active:bg-gray-200 flex items-center justify-center" onClick={() => setAdding(false)} aria-label="Cancel">
                <X size={16} />
              </button>
            </div>
            <ul className="mt-2 max-h-56 overflow-y-auto space-y-1">
              {query.trim() && (
                <li>
                  <button onClick={createAndAdd} className="w-full text-left px-3 py-2 rounded-lg text-sm bg-white border border-dashed border-gray-300 active:bg-gray-100">
                    <Plus size={13} className="inline -mt-0.5" /> New Next Action: <b>{query.trim()}</b>
                  </button>
                </li>
              )}
              {candidates.map((c) => (
                <li key={c.id}>
                  <button onClick={() => addId(c.id)} className="w-full text-left px-3 py-2 rounded-lg bg-white border border-gray-200 active:bg-gray-100">
                    <span className="block text-sm text-gray-800">{c.title}</span>
                    <span className="flex gap-1 mt-0.5">
                      {c.ready && <span className="badge bg-teal-50 text-teal-700">Ready</span>}
                      {projectTitle(c.projectId) && <span className="badge bg-purple-50 text-purple-600">{projectTitle(c.projectId)}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {!query.trim() && candidates.length === 0 && (
                <li className="text-xs text-gray-400 text-center py-3">No Next Actions yet — type one above.</li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Sheet ────────────────────────────────────────────────────────────────────

/** How the previous week went — shown when starting a new one. */
export function LastWeekSummary() {
  const week = useWeek();
  const taskState = useTaskState();
  if (!week.plan) return null;
  const ids = week.plan.topTaskIds;
  return (
    <div className="mb-4 rounded-xl bg-gray-50 border border-gray-200 p-3 text-xs text-gray-600">
      <p className="font-semibold text-gray-700 flex items-center gap-1">
        <CalendarClock size={13} /> {week.status === 'active' ? `Current week · ${dueLabel(week)}` : 'Last week'}
      </p>
      <p className="mt-1">{week.plan.goal || 'No goal written'}</p>
      <p className="mt-1 text-gray-500">
        {ids.filter((id) => taskState(id).state === 'done').length}/{ids.length} top tasks done. Unfinished ones are carried over
        below — keep, swap or drop them.
      </p>
    </div>
  );
}

/** Edit the running week, or (fresh) start a new 7-day week from today. */
export function WeeklyPlanSheet({ fresh = false, onClose }: { fresh?: boolean; onClose: () => void }) {
  const today = useToday();
  const savePlan = useWeekStore((s) => s.savePlan);
  const start = useWeekDraftStart(fresh);
  const [draft, setDraft] = useState<WeekDraft>(start.draft);
  const [creating] = useState(start.creating);

  return (
    <BottomSheet
      eyebrow={creating ? 'New week · runs 7 days from today' : 'This week'}
      title={
        <span className="flex items-center gap-2">
          <Star size={18} className="text-amber-500" /> Weekly focus
        </span>
      }
      onClose={onClose}
      footer={
        <button
          className="w-full h-12 rounded-xl bg-amber-500 text-white font-semibold active:bg-amber-600 disabled:opacity-50"
          disabled={!draft.goal.trim() && draft.topTaskIds.length === 0}
          onClick={() => {
            savePlan(today, draft, { fresh: creating });
            onClose();
          }}
        >
          Save weekly focus
        </button>
      }
    >
      {creating && <LastWeekSummary />}
      <WeeklyPlanEditor draft={draft} onChange={setDraft} />
    </BottomSheet>
  );
}
