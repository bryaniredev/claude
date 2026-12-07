import { useMemo, useState } from 'react';
import { Plus, Check, Search, LayoutGrid, List, Star } from 'lucide-react';
import BottomSheet from './BottomSheet';
import EisenhowerMatrix, { FlagToggles } from './EisenhowerMatrix';
import { quadrantRank } from '../lib/quadrants';
import { useGTDStore } from '../store/gtdStore';
import { useDailyStore, DAILY_LIMIT, itemsForDay } from '../store/dailyStore';
import { useWeekStore, weekState } from '../store/weekStore';
import { todayKey } from '../lib/dates';
import { planNextAction } from '../lib/tasks';
import { prettyDay } from '../lib/dates';
import { CONTEXTS, type GTDItem } from '../types';
import { useTrackerStore } from '../store/trackerStore';
import { activeTrackers, KIND_META, needsNudge, pace, planTrackerSession } from '../lib/trackers';

/** Pick priorities for a day straight from your GTD Next Actions. */
export default function NextActionPicker({ date, onClose }: { date: string; onClose: () => void }) {
  const gtdItems = useGTDStore((s) => s.items);
  const projects = useGTDStore((s) => s.projects);
  const daily = useDailyStore((s) => s.items);
  const [query, setQuery] = useState('');
  const [context, setContext] = useState('');
  const [view, setView] = useState<'list' | 'matrix'>('list');
  const plans = useWeekStore((s) => s.plans);
  const week = weekState(plans, todayKey());
  const topIds = useMemo(() => (week.status === 'active' ? week.plan?.topTaskIds ?? [] : []), [week.status, week.plan]);

  const allTrackers = useTrackerStore((s) => s.trackers);
  const trackers = activeTrackers(allTrackers);
  const dayCount = itemsForDay(daily, date).length;
  const slotsLeft = DAILY_LIMIT - dayCount;
  const plannedIds = new Set(daily.filter((d) => d.status === 'active').map((d) => d.gtdItemId));

  const candidates = useMemo(
    () =>
      gtdItems
        .filter((i) => i.status === 'next-action')
        .filter((i) => !context || i.context === context)
        .filter((i) => !query || i.title.toLowerCase().includes(query.toLowerCase()))
        // This week's top 3 first, then what you've marked Ready on the board, then Urgent/Important.
        .sort(
          (a, b) =>
            rankTop(topIds, a.id) - rankTop(topIds, b.id) ||
            Number(Boolean(b.ready)) - Number(Boolean(a.ready)) ||
            quadrantRank(a) - quadrantRank(b) ||
            a.createdAt.localeCompare(b.createdAt)
        ),
    [gtdItems, context, query, topIds]
  );

  function addButton(item: GTDItem) {
    const planned = plannedIds.has(item.id);
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (!planned) planNextAction(item.id, date);
        }}
        disabled={planned || slotsLeft <= 0}
        className={`w-9 h-9 shrink-0 flex items-center justify-center rounded-lg ${
          planned
            ? 'bg-green-100 text-green-600'
            : slotsLeft <= 0
            ? 'bg-gray-100 text-gray-300'
            : 'bg-blue-600 text-white active:bg-blue-700'
        }`}
        aria-label={planned ? 'Already planned' : 'Add to list'}
      >
        {planned ? <Check size={16} /> : <Plus size={18} />}
      </button>
    );
  }

  const projectTitle = (id?: string) => projects.find((p) => p.id === id)?.title;

  return (
    <BottomSheet
      eyebrow={`Pick for ${prettyDay(date).toLowerCase()}`}
      title={
        <span>
          From Next Actions{' '}
          <span className={`text-sm font-medium ${slotsLeft > 0 ? 'text-blue-600' : 'text-green-600'}`}>
            · {slotsLeft > 0 ? `${slotsLeft} slot${slotsLeft !== 1 ? 's' : ''} left` : 'list full'}
          </span>
        </span>
      }
      onClose={onClose}
      footer={
        <button className="btn-primary w-full justify-center h-12" onClick={onClose}>
          Done
        </button>
      }
    >
      <p className="text-xs text-gray-500 mb-3">
        Ivy Lee: pick the <b>most important</b> things, not the easiest. This week's{' '}
        <b className="text-amber-700">★ top 3</b> come first, then anything you've marked <b className="text-teal-700">Ready</b> on the board.
      </p>
      {trackers.length > 0 && !query && (
        <div className="mb-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Ongoing — add a session</p>
          <ul className="space-y-1.5">
            {trackers.map((t) => {
              const planned = daily.some((d) => d.trackerId === t.id && d.status === 'active');
              const nudge = needsNudge(t, todayKey());
              return (
                <li key={t.id} className="flex items-center gap-2 p-2.5 rounded-xl border border-gray-200 bg-white">
                  <span aria-hidden>{KIND_META[t.kind].emoji}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 leading-snug truncate">{t.title}</p>
                    <p className={`text-[11px] ${nudge ? 'text-rose-600 font-semibold' : 'text-gray-400'}`}>
                      {pace(t, todayKey()).pct}% · {t.sessionMinutes} min session{nudge ? ' · needs attention' : ''}
                    </p>
                  </div>
                  <button
                    onClick={() => !planned && planTrackerSession(t.id, date)}
                    disabled={planned || slotsLeft <= 0}
                    className={`w-9 h-9 shrink-0 flex items-center justify-center rounded-lg ${
                      planned ? 'bg-green-100 text-green-600' : slotsLeft <= 0 ? 'bg-gray-100 text-gray-300' : 'bg-teal-600 text-white active:bg-teal-700'
                    }`}
                    aria-label={planned ? 'Session already planned' : `Add a ${t.title} session`}
                  >
                    {planned ? <Check size={16} /> : <Plus size={18} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex gap-2 mb-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="input pl-9 h-10"
            placeholder="Search…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select className="input w-auto h-10 text-xs" value={context} onChange={(e) => setContext(e.target.value)}>
          <option value="">All</option>
          {CONTEXTS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          className="btn-secondary h-10 px-2.5"
          onClick={() => setView((v) => (v === 'list' ? 'matrix' : 'list'))}
          aria-label={view === 'list' ? 'Matrix view' : 'List view'}
          title={view === 'list' ? 'Urgent/Important matrix' : 'List'}
        >
          {view === 'list' ? <LayoutGrid size={16} /> : <List size={16} />}
        </button>
      </div>

      {candidates.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">
          {gtdItems.some((i) => i.status === 'next-action')
            ? 'No matching Next Actions.'
            : 'No Next Actions yet — capture in the Inbox and clarify, or type a priority directly.'}
        </p>
      ) : view === 'matrix' ? (
        <EisenhowerMatrix items={candidates} renderAction={addButton} />
      ) : (
        <ul className="space-y-1.5">
          {candidates.map((item) => (
            <li key={item.id} className="flex items-center gap-2 p-2.5 rounded-xl border border-gray-200 bg-white">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 leading-snug">{item.title}</p>
                <div className="flex flex-wrap gap-1 mt-1">
                  {topIds.includes(item.id) && (
                    <span className="badge bg-amber-100 text-amber-700 gap-0.5">
                      <Star size={10} fill="currentColor" /> Week top 3
                    </span>
                  )}
                  {item.ready && <span className="badge bg-teal-50 text-teal-700">Ready</span>}
                  {item.context && <span className="badge bg-gray-100 text-gray-500">{item.context}</span>}
                  {item.timeEstimate && <span className="badge bg-gray-100 text-gray-500">{item.timeEstimate} min</span>}
                  {projectTitle(item.projectId) && (
                    <span className="badge bg-purple-50 text-purple-600">{projectTitle(item.projectId)}</span>
                  )}
                </div>
              </div>
              <div className="hidden sm:block">
                <FlagToggles item={item} />
              </div>
              {addButton(item)}
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}

function rankTop(topIds: string[], id: string): number {
  const i = topIds.indexOf(id);
  return i === -1 ? topIds.length + 1 : i;
}
