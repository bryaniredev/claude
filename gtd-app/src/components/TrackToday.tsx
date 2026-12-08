import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Minus, Plus, Repeat, Gauge } from 'lucide-react';
import { useHabitStore } from '../store/habitStore';
import { useTrackerStore, type Tracker } from '../store/trackerStore';
import { useToday } from '../hooks/useNow';
import { weekdayOf } from '../lib/dates';
import { HabitsToday } from './Habits';
import { SessionButton, TrackerBar } from './Ongoing';
import { KIND_META, activeTrackers, amountLabel, fmt, pace } from '../lib/trackers';

export const TRACK_ANCHOR = 'track-today';

/** One-line summary under the GTD Ivy Lee header; tap to jump to the tracking section. */
export function TrackSummary({ className = '' }: { className?: string }) {
  const today = useToday();
  const habits = useHabitStore((s) => s.habits);
  const trackers = activeTrackers(useTrackerStore((s) => s.trackers));
  const due = habits.filter((h) => !h.archived && h.days.includes(weekdayOf(today)));
  const habitsDone = due.filter((h) => h.checkIns.includes(today)).length;
  const touchedToday = trackers.filter((t) => t.logs.some((l) => l.date === today && l.amount > 0)).length;
  const nudge = trackers.filter((t) => ['behind', 'idle'].includes(pace(t, today).status)).length;

  return (
    <button
      onClick={() => document.getElementById(TRACK_ANCHOR)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      className={`w-full flex items-center gap-2 px-3 h-10 rounded-xl bg-white border border-gray-200 text-xs text-left active:bg-gray-50 ${className}`}
    >
      <Activity size={15} className="text-teal-600 shrink-0" />
      <span className="font-semibold text-gray-700">Track today</span>
      <span className="flex-1 min-w-0 truncate text-gray-500">
        {due.length > 0 ? `Habits ${habitsDone}/${due.length}` : 'No habits due'}
        {' · '}
        {trackers.length > 0 ? `Ongoing ${touchedToday}/${trackers.length} moved` : 'Nothing ongoing'}
        {nudge > 0 && <span className="text-rose-600 font-semibold"> · {nudge} behind</span>}
      </span>
      <span className="text-teal-700 font-semibold shrink-0">Update ↓</span>
    </button>
  );
}

/** Habits due today and Ongoing trackers, each updatable in a tap. */
export default function TrackToday() {
  const today = useToday();
  const habits = useHabitStore((s) => s.habits);
  const allTrackers = useTrackerStore((s) => s.trackers);
  const trackers = activeTrackers(allTrackers);
  const due = habits.filter((h) => !h.archived && h.days.includes(weekdayOf(today)));
  const habitsDone = due.filter((h) => h.checkIns.includes(today)).length;

  return (
    <section id={TRACK_ANCHOR} className="scroll-mt-4 rounded-2xl bg-white border border-gray-200 p-3 space-y-4" aria-label="Track today">
      <div>
        <div className="flex items-center gap-2 mb-2 px-1">
          <Repeat size={15} className="text-green-600" />
          <p className="text-sm font-semibold text-gray-800 flex-1">Habits today</p>
          {due.length > 0 && (
            <span className="text-xs text-gray-400">
              {habitsDone}/{due.length} done
            </span>
          )}
        </div>
        {due.length > 0 ? (
          <HabitsToday />
        ) : (
          <p className="text-xs text-gray-500 px-1">
            {habits.some((h) => !h.archived) ? 'None scheduled for today. ' : 'No habits yet. '}
            <Link to="/progress?tab=habits" className="text-green-700 font-semibold">
              {habits.some((h) => !h.archived) ? 'See all habits' : 'Add a habit'}
            </Link>
          </p>
        )}
      </div>

      <div>
        <div className="flex items-center gap-2 mb-2 px-1">
          <Gauge size={15} className="text-teal-600" />
          <p className="text-sm font-semibold text-gray-800 flex-1">Ongoing</p>
          <Link to="/ongoing" className="text-xs text-teal-700 font-semibold">
            All →
          </Link>
        </div>
        {trackers.length > 0 ? (
          <div className="space-y-2">
            {trackers.map((t) => (
              <OngoingQuickRow key={t.id} t={t} />
            ))}
          </div>
        ) : (
          <p className="text-xs text-gray-500 px-1">
            Audiobooks, courses, long reads.{' '}
            <Link to="/ongoing?new=1" className="text-teal-700 font-semibold">
              Track one
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}

function OngoingQuickRow({ t }: { t: Tracker }) {
  const today = useToday();
  const { logProgress, setProgress } = useTrackerStore();
  const p = pace(t, today);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const loggedToday = t.logs.filter((l) => l.date === today).reduce((a, l) => a + l.amount, 0);

  function save() {
    const n = Number(value);
    if (value.trim() !== '' && !Number.isNaN(n)) setProgress(t.id, n, today);
    setEditing(false);
  }

  return (
    <div className="rounded-xl border border-gray-200 p-2.5">
      <div className="flex items-center gap-2">
        <span aria-hidden>{KIND_META[t.kind].emoji}</span>
        <p className="text-sm font-medium text-gray-900 flex-1 min-w-0 truncate">{t.title}</p>
        {p.status === 'behind' && <span className="badge bg-rose-50 text-rose-700 px-1.5 py-0 text-[10px]">Behind</span>}
        {p.status === 'idle' && <span className="badge bg-amber-50 text-amber-700 px-1.5 py-0 text-[10px]">{p.idleDays}d quiet</span>}
        {loggedToday > 0 && <span className="badge bg-teal-50 text-teal-700 px-1.5 py-0 text-[10px]">+{amountLabel(t, loggedToday)} today</span>}
      </div>
      <div className="mt-2">
        <TrackerBar t={t} p={p} thin />
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        <button
          onClick={() => logProgress(t.id, -t.perSession, today)}
          disabled={t.current <= 0}
          className="w-9 h-9 rounded-lg bg-gray-50 text-gray-500 flex items-center justify-center active:bg-gray-100 disabled:text-gray-200 shrink-0"
          aria-label={`Take ${amountLabel(t, t.perSession)} off ${t.title}`}
        >
          <Minus size={15} />
        </button>
        {editing ? (
          <span className="flex items-center gap-1 flex-1 min-w-0">
            <input
              type="number"
              inputMode="decimal"
              className="input h-9 py-1 w-20"
              value={value}
              autoFocus
              aria-label={`Where you are in ${t.title}`}
              onChange={(e) => setValue(e.target.value)}
              onBlur={save}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
            <span className="text-xs text-gray-500 truncate">{t.unit === '%' ? '%' : `of ${amountLabel(t, t.total)}`}</span>
          </span>
        ) : (
          <button
            onClick={() => {
              setValue(String(t.current));
              setEditing(true);
            }}
            className="flex-1 min-w-0 h-9 rounded-lg text-sm text-gray-800 text-center underline decoration-dotted decoration-gray-300 underline-offset-4"
            title="Tap to type where you are"
            aria-label={`${t.title}: ${fmt(t.current)} of ${amountLabel(t, t.total)}. Tap to type a new value`}
          >
            <b>{t.unit === '%' ? `${fmt(t.current)}%` : fmt(t.current)}</b>
            <span className="text-gray-400"> {t.unit === '%' ? '' : `/ ${fmt(t.total)}`} · {p.pct}%</span>
          </button>
        )}
        <button
          onClick={() => logProgress(t.id, t.perSession, today)}
          className="h-9 px-2.5 rounded-lg bg-teal-600 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap active:bg-teal-700 shrink-0"
          aria-label={`Add ${amountLabel(t, t.perSession)} to ${t.title}`}
        >
          <Plus size={13} /> {amountLabel(t, t.perSession)}
        </button>
      </div>
      <div className="mt-1.5 flex justify-end">
        <SessionButton t={t} label={`Plan a ${t.sessionMinutes}m session today`} />
      </div>
    </div>
  );
}
