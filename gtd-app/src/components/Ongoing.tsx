import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Gauge, Pencil, Plus, Trash2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import BottomSheet from './BottomSheet';
import { useTrackerStore, type Tracker, type TrackerInput, type TrackerKind } from '../store/trackerStore';
import { useDailyStore, itemsForDay, DAILY_LIMIT } from '../store/dailyStore';
import { useToday } from '../hooks/useNow';
import { KIND_META, amountLabel, fmt, pace, planTrackerSession, activeTrackers, needsNudge, type Pace } from '../lib/trackers';
import { daysBetween } from '../lib/dates';

const STATUS_STYLE: Record<Pace['status'], { chip: string; label: string; bar: string }> = {
  done: { chip: 'bg-green-100 text-green-700', label: 'Finished', bar: 'bg-green-500' },
  behind: { chip: 'bg-rose-100 text-rose-700', label: 'Behind pace', bar: 'bg-rose-500' },
  idle: { chip: 'bg-amber-100 text-amber-700', label: 'Gone quiet', bar: 'bg-amber-500' },
  'on-pace': { chip: 'bg-teal-100 text-teal-700', label: 'On pace', bar: 'bg-teal-500' },
  steady: { chip: 'bg-blue-100 text-blue-700', label: 'Moving', bar: 'bg-blue-500' },
  new: { chip: 'bg-gray-100 text-gray-600', label: 'Not started', bar: 'bg-blue-500' },
};

const shortDate = (key: string) => format(parseISO(key), 'MMM d');

/** One plain-English line about where this tracker stands. */
export function PaceLine({ t, p }: { t: Tracker; p: Pace }) {
  const rate = p.perWeek > 0 ? `~${amountLabel(t, p.perWeek)}/week` : '';
  let text: string;
  switch (p.status) {
    case 'done':
      text = `Finished ${t.completedAt ? shortDate(t.completedAt.slice(0, 10)) : ''} 🎉`;
      break;
    case 'behind':
      text =
        p.daysLeft! < 0
          ? `Finish-by date (${shortDate(t.targetDate!)}) has passed — pick a new one or push on.`
          : `Need ${amountLabel(t, p.needPerWeek!)}/week to finish by ${shortDate(t.targetDate!)}${rate ? ` — you're doing ${rate}` : ''}.`;
      break;
    case 'idle':
      text = `Untouched for ${p.idleDays} days.${p.needPerWeek ? ` Need ${amountLabel(t, p.needPerWeek)}/week from here.` : ''}`;
      break;
    case 'on-pace':
      text =
        p.projected && p.projected > t.targetDate!
          ? `On track so far — keep to ${amountLabel(t, p.needPerWeek!)}/week to finish by ${shortDate(t.targetDate!)}${rate ? ` (recently ${rate})` : ''}.`
          : `${rate}${p.projected ? ` → finish ≈ ${shortDate(p.projected)}` : ''} · target ${shortDate(t.targetDate!)}`;
      break;
    case 'steady':
      text = `${rate}${p.projected ? ` → finish ≈ ${shortDate(p.projected)}` : ''}`;
      break;
    default:
      text = t.targetDate
        ? `Need ${amountLabel(t, p.needPerWeek!)}/week to finish by ${shortDate(t.targetDate)}.`
        : 'Log your first session to see your pace.';
  }
  return <p className="text-xs text-gray-500 leading-snug">{text}</p>;
}

export function TrackerBar({ t, p, thin }: { t: Tracker; p: Pace; thin?: boolean }) {
  const expectedPct = p.expected !== undefined ? Math.min(100, (p.expected / t.total) * 100) : undefined;
  return (
    <div className={`relative ${thin ? 'h-1.5' : 'h-2.5'} rounded-full bg-gray-100`}>
      <div className={`h-full rounded-full ${STATUS_STYLE[p.status].bar}`} style={{ width: `${Math.max(2, p.pct)}%` }} />
      {expectedPct !== undefined && p.status !== 'done' && (
        <div
          className="absolute -top-1 -bottom-1 w-0.5 bg-gray-400 rounded"
          style={{ left: `${expectedPct}%` }}
          title="Where you'd be on a steady pace to your finish-by date"
        />
      )}
    </div>
  );
}

export function SessionButton({ t, compact, label }: { t: Tracker; compact?: boolean; label?: string }) {
  const today = useToday();
  const daily = useDailyStore((s) => s.items);
  const planned = daily.some((d) => d.trackerId === t.id && d.status === 'active');
  const doneToday = daily.some((d) => d.trackerId === t.id && d.status === 'done' && d.date === today);
  const full = itemsForDay(daily, today).length >= DAILY_LIMIT;
  if (planned || doneToday)
    return (
      <span className={`h-9 px-2.5 rounded-lg bg-green-50 text-green-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap`}>
        <Check size={13} /> {doneToday && !planned ? 'Done today' : 'On today'}
      </span>
    );
  return (
    <button
      onClick={() => planTrackerSession(t.id, today)}
      disabled={full}
      className="h-9 px-2.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap active:bg-blue-100 disabled:bg-gray-50 disabled:text-gray-300"
      title={full ? `Today's list is full (${DAILY_LIMIT})` : `Add a ${t.sessionMinutes} min session to today's GTD Ivy Lee list`}
    >
      <Plus size={13} /> {label ?? (compact ? 'Today' : `Today · ${t.sessionMinutes}m`)}
    </button>
  );
}

export function TrackerCard({ t, onEdit }: { t: Tracker; onEdit: () => void }) {
  const today = useToday();
  const { logProgress, setProgress } = useTrackerStore();
  const p = pace(t, today);
  const [updating, setUpdating] = useState(false);
  const [value, setValue] = useState(String(t.current));
  const meta = KIND_META[t.kind];
  const style = STATUS_STYLE[p.status];

  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <span className="text-2xl leading-none mt-0.5" aria-hidden>
          {meta.emoji}
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-gray-900 leading-snug">{t.title}</p>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <span className={`badge ${style.chip}`}>{style.label}</span>
            <span className="text-xs text-gray-400">{meta.label}</span>
          </div>
        </div>
        <button onClick={onEdit} className="w-9 h-9 -mr-1 -mt-1 flex items-center justify-center rounded-lg text-gray-400 active:bg-gray-100" aria-label={`Edit ${t.title}`}>
          <Pencil size={15} />
        </button>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between mb-1.5">
          <p className="text-sm font-medium text-gray-800">
            {t.unit === '%' ? `${fmt(t.current)}%` : `${fmt(t.current)} / ${amountLabel(t, t.total)}`}
          </p>
          <p className="text-sm font-bold text-gray-900">{p.pct}%</p>
        </div>
        <TrackerBar t={t} p={p} />
        <div className="mt-2">
          <PaceLine t={t} p={p} />
        </div>
      </div>

      {p.status !== 'done' &&
        (updating ? (
          <div className="mt-3 flex items-center gap-2">
            <label className="text-xs text-gray-500 shrink-0">Now at</label>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={t.total}
              className="input py-1.5 w-24"
              value={value}
              autoFocus
              onChange={(e) => setValue(e.target.value)}
            />
            <span className="text-xs text-gray-500 flex-1">{t.unit === '%' ? '%' : `of ${fmt(t.total)}`}</span>
            <button
              className="btn-primary py-1.5 px-3 text-xs"
              onClick={() => {
                const n = Number(value);
                if (!Number.isNaN(n)) setProgress(t.id, n, today);
                setUpdating(false);
              }}
            >
              Save
            </button>
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-1.5">
            <button
              onClick={() => logProgress(t.id, t.perSession, today)}
              className="h-9 px-2.5 rounded-lg bg-teal-50 text-teal-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap active:bg-teal-100"
            >
              <Plus size={13} /> {amountLabel(t, t.perSession)}
            </button>
            <button
              onClick={() => {
                setValue(String(t.current));
                setUpdating(true);
              }}
              className="h-9 px-2.5 rounded-lg bg-gray-50 text-gray-600 text-xs font-medium whitespace-nowrap active:bg-gray-100"
            >
              Set progress
            </button>
            <span className="flex-1" />
            <SessionButton t={t} />
          </div>
        ))}
    </div>
  );
}

/** Compact list for the Dashboard, Guide and Weekly Review. */
export function OngoingSummary({ className = '', showEmpty = false }: { className?: string; showEmpty?: boolean }) {
  const today = useToday();
  const trackers = activeTrackers(useTrackerStore((s) => s.trackers));
  if (!trackers.length && !showEmpty) return null;
  const sorted = [...trackers].sort((a, b) => Number(needsNudge(b, today)) - Number(needsNudge(a, today)));
  return (
    <div className={`card p-4 ${className}`}>
      <Link to="/ongoing" className="flex items-center gap-2 mb-3">
        <Gauge size={16} className="text-teal-600" />
        <p className="font-semibold text-gray-900 text-sm flex-1">Ongoing</p>
        <ChevronRight size={16} className="text-gray-300" />
      </Link>
      {!trackers.length ? (
        <p className="text-xs text-gray-500">
          Track audiobooks, courses and other long hauls by progress. <Link to="/ongoing?new=1" className="text-teal-700 font-semibold">Add one</Link>
        </p>
      ) : (
        <ul className="space-y-3">
          {sorted.map((t) => {
            const p = pace(t, today);
            return (
              <li key={t.id} className="flex items-center gap-3">
                <span aria-hidden>{KIND_META[t.kind].emoji}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <p className="text-sm text-gray-800 truncate flex-1">{t.title}</p>
                    <span className={`text-[11px] font-semibold ${p.status === 'behind' ? 'text-rose-600' : p.status === 'idle' ? 'text-amber-600' : 'text-gray-400'}`}>
                      {p.status === 'behind' ? 'behind' : p.status === 'idle' ? `${p.idleDays}d quiet` : `${p.pct}%`}
                    </span>
                  </div>
                  <div className="mt-1">
                    <TrackerBar t={t} p={p} thin />
                  </div>
                </div>
                <SessionButton t={t} compact />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Quick "where are you now?" updates — used in the Weekly Review. */
export function OngoingQuickUpdate() {
  const today = useToday();
  const { trackers, setProgress } = useTrackerStore();
  const active = activeTrackers(trackers);
  const [values, setValues] = useState<Record<string, string>>({});
  if (!active.length)
    return (
      <p className="text-sm text-gray-500">
        Nothing ongoing yet. Got an audiobook, course or long read on the go?{' '}
        <Link to="/ongoing?new=1" className="text-teal-700 font-semibold">Track it</Link>
      </p>
    );
  return (
    <ul className="space-y-3">
      {active.map((t) => {
        const p = pace(t, today);
        const v = values[t.id] ?? String(t.current);
        return (
          <li key={t.id} className="rounded-xl border border-gray-200 p-3">
            <div className="flex items-center gap-2">
              <span aria-hidden>{KIND_META[t.kind].emoji}</span>
              <p className="text-sm font-medium text-gray-900 flex-1 min-w-0 truncate">{t.title}</p>
              <span className="text-xs font-semibold text-gray-500">{p.pct}%</span>
            </div>
            <div className="mt-2">
              <TrackerBar t={t} p={p} thin />
            </div>
            <div className="mt-2">
              <PaceLine t={t} p={p} />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <label className="text-xs text-gray-500 shrink-0" htmlFor={`rv-${t.id}`}>
                Now at
              </label>
              <input
                id={`rv-${t.id}`}
                type="number"
                inputMode="decimal"
                className="input py-1 w-20"
                value={v}
                onChange={(e) => setValues((s) => ({ ...s, [t.id]: e.target.value }))}
                onBlur={() => {
                  const n = Number(v);
                  if (!Number.isNaN(n) && n !== t.current) setProgress(t.id, n, today);
                }}
              />
              <span className="text-xs text-gray-500">{t.unit === '%' ? '%' : `of ${amountLabel(t, t.total)}`}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const SESSION_MINUTES = [15, 20, 30, 45, 60, 90];

/** Create or edit a tracker. With `initialTitle`, it's re-filing a Next Action. */
export function TrackerEditorSheet({
  tracker,
  initialTitle,
  onSave,
  onClose,
}: {
  tracker?: Tracker;
  initialTitle?: string;
  onSave: (input: TrackerInput) => void;
  onClose: () => void;
}) {
  const today = useToday();
  const { deleteTracker } = useTrackerStore();
  const [title, setTitle] = useState(tracker?.title ?? initialTitle ?? '');
  const [kind, setKind] = useState<TrackerKind>(tracker?.kind ?? guessKind(initialTitle ?? ''));
  const [unit, setUnit] = useState(tracker?.unit ?? KIND_META[guessKind(initialTitle ?? '')].units[0]);
  const [total, setTotal] = useState(tracker ? String(tracker.total) : '');
  const [current, setCurrent] = useState(tracker ? String(tracker.current) : '0');
  const [perSession, setPerSession] = useState(tracker ? String(tracker.perSession) : '1');
  const [minutes, setMinutes] = useState(tracker?.sessionMinutes ?? 30);
  const [targetDate, setTargetDate] = useState(tracker?.targetDate ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const pct = unit === '%';
  const totalN = pct ? 100 : Number(total);
  const currentN = Number(current) || 0;
  const perN = Number(perSession);
  const valid = title.trim() && totalN > 0 && perN > 0 && currentN >= 0 && currentN <= totalN;

  const daysLeft = targetDate ? daysBetween(today, targetDate) : undefined;
  const need = valid && daysLeft !== undefined && daysLeft > 0 ? ((totalN - currentN) * 7) / daysLeft : undefined;

  function pickKind(k: TrackerKind) {
    setKind(k);
    if (!KIND_META[k].units.includes(unit)) setUnit(KIND_META[k].units[0]);
  }

  function save() {
    if (!valid) return;
    onSave({ title, kind, unit, total: totalN, current: currentN, perSession: perN, sessionMinutes: minutes, targetDate: targetDate || undefined });
    onClose();
  }

  return (
    <BottomSheet
      eyebrow={tracker ? 'Edit ongoing' : initialTitle ? 'Track as ongoing' : 'New ongoing'}
      title={tracker ? tracker.title : 'Something you chip away at'}
      onClose={onClose}
      footer={
        <button className="btn-primary w-full justify-center py-3" disabled={!valid} onClick={save}>
          {tracker ? 'Save changes' : 'Start tracking'}
        </button>
      }
    >
      {!tracker && (
        <p className="text-sm text-gray-500 mb-4">
          Too big for one sitting, but not a project with separate steps — you just keep going until it's finished. Give it a
          finish line and log sessions as you go.
        </p>
      )}

      <label className="block text-sm font-semibold text-gray-800 mb-1" htmlFor="trk-title">
        What is it?
      </label>
      <input id="trk-title" className="input mb-3" value={title} placeholder="e.g. Atomic Habits (audiobook)" onChange={(e) => setTitle(e.target.value)} />

      <div className="grid grid-cols-4 gap-1.5 mb-3">
        {(Object.keys(KIND_META) as TrackerKind[]).map((k) => (
          <button
            key={k}
            onClick={() => pickKind(k)}
            className={`h-14 rounded-xl border text-xs font-medium flex flex-col items-center justify-center gap-0.5 ${
              kind === k ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-gray-200 text-gray-600'
            }`}
          >
            <span className="text-lg leading-none">{KIND_META[k].emoji}</span>
            {KIND_META[k].label}
          </button>
        ))}
      </div>

      <label className="block text-sm font-semibold text-gray-800 mb-1">Measure progress in</label>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {[...new Set([...KIND_META[kind].units, ...(KIND_META[kind].units.includes(unit) ? [] : [unit])])].map((u) => (
          <button
            key={u}
            onClick={() => setUnit(u)}
            className={`h-8 px-3 rounded-full text-xs font-semibold ${unit === u ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600'}`}
          >
            {u === '%' ? 'percent' : u}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        {!pct && (
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="trk-total">
              Total {unit}
            </label>
            <input id="trk-total" type="number" inputMode="decimal" min={1} className="input" placeholder="e.g. 24" value={total} onChange={(e) => setTotal(e.target.value)} />
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="trk-current">
            {tracker ? 'Where you are now' : 'Already done'}
          </label>
          <input id="trk-current" type="number" inputMode="decimal" min={0} className="input" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="trk-per">
            One session ≈ ({pct ? '%' : unit})
          </label>
          <input id="trk-per" type="number" inputMode="decimal" min={0.1} step="any" className="input" value={perSession} onChange={(e) => setPerSession(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="trk-min">
            Session length
          </label>
          <select id="trk-min" className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {SESSION_MINUTES.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="trk-date">
        Finish by <span className="font-normal text-gray-400">(optional)</span>
      </label>
      <input id="trk-date" type="date" className="input" min={today} value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
      <p className="text-xs text-gray-500 mt-1.5">
        {need !== undefined
          ? `That's about ${amountLabel({ unit }, need)} a week — roughly ${Math.max(1, Math.ceil(need / perN))} session${Math.ceil(need / perN) === 1 ? '' : 's'} a week.`
          : 'With a date, the Guide tells you when you fall behind. Without one, it nudges you if it goes quiet for a week.'}
      </p>

      {tracker && (
        <div className="mt-6 pt-4 border-t border-gray-100">
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <p className="text-xs text-gray-600 flex-1">Delete this tracker and its history?</p>
              <button className="btn-secondary py-1.5 px-3 text-xs" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
              <button
                className="btn-danger py-1.5 px-3 text-xs"
                onClick={() => {
                  deleteTracker(tracker.id);
                  onClose();
                }}
              >
                Delete
              </button>
            </div>
          ) : (
            <button className="text-xs text-red-500 flex items-center gap-1" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={13} /> Delete tracker
            </button>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function guessKind(title: string): TrackerKind {
  const t = title.toLowerCase();
  if (/audio|listen|audible|podcast/.test(t)) return 'audiobook';
  if (/course|class|lesson|udemy|coursera|module|learn|certif/.test(t)) return 'course';
  if (/read|book|novel/.test(t)) return 'book';
  return 'other';
}
