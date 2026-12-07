/**
 * Pace maths for Ongoing trackers, plus the actions that tie them to
 * GTD Ivy Lee (a "session" is a normal priority on today's list).
 */
import { useTrackerStore, type Tracker, type TrackerInput, type TrackerKind } from '../store/trackerStore';
import { useDailyStore } from '../store/dailyStore';
import { useGTDStore } from '../store/gtdStore';
import { useWeekStore, weekState } from '../store/weekStore';
import { daysBetween, shiftDay } from './dates';

export const IDLE_DAYS = 7;

export const KIND_META: Record<TrackerKind, { label: string; units: string[]; emoji: string }> = {
  audiobook: { label: 'Audiobook', units: ['chapters', 'hours', '%'], emoji: '🎧' },
  book: { label: 'Book', units: ['pages', 'chapters', '%'], emoji: '📖' },
  course: { label: 'Course', units: ['lessons', 'modules', 'hours', '%'], emoji: '🎓' },
  other: { label: 'Other', units: ['sessions', 'hours', '%'], emoji: '📈' },
};

export type PaceStatus = 'done' | 'behind' | 'idle' | 'on-pace' | 'steady' | 'new';

export interface Pace {
  pct: number;
  remaining: number;
  /** Day progress was last logged (or the start day). */
  lastActive: string;
  idleDays: number;
  /** Recent rate, in units per week. */
  perWeek: number;
  /** When you'll finish at the recent rate. */
  projected?: string;
  /** Units per week needed to hit the finish-by date. */
  needPerWeek?: number;
  daysLeft?: number;
  /** Where you'd be today on a straight line from start to finish-by date. */
  expected?: number;
  status: PaceStatus;
}

export function fmt(n: number): string {
  return String(Math.round(n * 10) / 10);
}

export function amountLabel(t: Pick<Tracker, 'unit'>, n: number): string {
  if (t.unit === '%') return `${fmt(n)}%`;
  const unit = n === 1 && t.unit.endsWith('s') ? t.unit.slice(0, -1) : t.unit;
  return `${fmt(n)} ${unit}`;
}

export function pace(t: Tracker, today: string): Pace {
  const remaining = Math.max(0, t.total - t.current);
  const pct = Math.round((t.current / t.total) * 100);
  const progressLogs = t.logs.filter((l) => l.amount > 0);
  const lastActive = progressLogs.length ? progressLogs[progressLogs.length - 1].date : t.startDate;
  const idleDays = daysBetween(lastActive, today);

  // Rate over the last 4 weeks (or since starting, at least a week so one session isn't extrapolated).
  const window = Math.min(28, Math.max(7, daysBetween(t.startDate, today) + 1));
  const since = shiftDay(today, -window);
  const recent = t.logs.filter((l) => l.date > since).reduce((sum, l) => sum + l.amount, 0);
  const perWeek = Math.max(0, (recent * 7) / window);
  const projected = remaining > 0 && perWeek > 0 ? shiftDay(today, Math.ceil((remaining / perWeek) * 7)) : undefined;

  let needPerWeek: number | undefined;
  let daysLeft: number | undefined;
  let expected: number | undefined;
  if (t.targetDate) {
    daysLeft = daysBetween(today, t.targetDate);
    needPerWeek = (remaining * 7) / Math.max(1, daysLeft);
    const span = Math.max(1, daysBetween(t.startDate, t.targetDate));
    const elapsed = Math.max(0, daysBetween(t.startDate, today));
    expected = t.startValue + (t.total - t.startValue) * Math.min(1, elapsed / span);
  }

  let status: PaceStatus;
  if (remaining === 0) status = 'done';
  else if (expected !== undefined && (daysLeft! < 0 || t.current + t.perSession < expected)) status = 'behind';
  else if (idleDays >= IDLE_DAYS) status = 'idle';
  else if (!progressLogs.length) status = 'new';
  else status = t.targetDate ? 'on-pace' : 'steady';

  return { pct, remaining, lastActive, idleDays, perWeek, projected, needPerWeek, daysLeft, expected, status };
}

export function needsNudge(t: Tracker, today: string): boolean {
  const s = pace(t, today).status;
  return s === 'behind' || s === 'idle';
}

export function activeTrackers(trackers: Tracker[]): Tracker[] {
  return trackers.filter((t) => !t.completedAt);
}

export function sessionPlanned(trackerId: string): boolean {
  return useDailyStore.getState().items.some((d) => d.trackerId === trackerId && d.status === 'active');
}

export function sessionTitle(t: Tracker): string {
  return `${t.title} — ${t.sessionMinutes} min session`;
}

/** Put one session of a tracker on a day's GTD Ivy Lee list. Ticking it off logs `perSession` progress. */
export function planTrackerSession(trackerId: string, date: string): boolean {
  const t = useTrackerStore.getState().trackers.find((x) => x.id === trackerId);
  if (!t || sessionPlanned(trackerId)) return false;
  const daily = useDailyStore.getState();
  const item = daily.addItem({ title: sessionTitle(t), date, estimateMinutes: t.sessionMinutes });
  if (!item) return false;
  daily.updateItem(item.id, { trackerId });
  return true;
}

/**
 * Re-file a Next Action (e.g. "Listen to Atomic Habits") as an Ongoing tracker.
 * If it was on today's list it stays there as a session of the new tracker.
 */
export function convertNextActionToTracker(gtdItemId: string, input: TrackerInput, today: string): Tracker {
  const tracker = useTrackerStore.getState().addTracker(input, today);
  const daily = useDailyStore.getState();
  daily.items
    .filter((d) => d.gtdItemId === gtdItemId && d.status === 'active')
    .forEach((d) => daily.updateItem(d.id, { gtdItemId: undefined, trackerId: tracker.id, title: sessionTitle(tracker), estimateMinutes: tracker.sessionMinutes }));
  const week = useWeekStore.getState();
  const ws = weekState(week.plans, today);
  if (ws.plan?.topTaskIds.includes(gtdItemId)) week.toggleTopTask(today, gtdItemId);
  useGTDStore.getState().deleteItem(gtdItemId);
  return tracker;
}
