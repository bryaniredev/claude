import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { generateId } from '../lib/dates';

/**
 * Ongoing trackers — things that take many sittings but aren't really projects:
 * an audiobook, a course, a long book. They have a measurable finish line
 * (24 chapters, 40 lessons) and progress you log a session at a time.
 */

export type TrackerKind = 'audiobook' | 'book' | 'course' | 'other';

export interface TrackerLog {
  id: string;
  date: string;
  /** Change in progress (can be negative when corrected downwards). */
  amount: number;
  /** Set when the progress came from ticking off an Ivy Lee session. */
  dailyItemId?: string;
}

export interface Tracker {
  id: string;
  title: string;
  kind: TrackerKind;
  /** e.g. 'chapters', 'lessons', 'pages', 'hours', '%'. */
  unit: string;
  total: number;
  /** Where you were when you started tracking. */
  startValue: number;
  current: number;
  /** How much one session usually covers — logged when a session is ticked off. */
  perSession: number;
  sessionMinutes: number;
  startDate: string;
  /** Optional finish-by date ('yyyy-MM-dd'). */
  targetDate?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  logs: TrackerLog[];
}

export type TrackerInput = Pick<Tracker, 'title' | 'kind' | 'unit' | 'total' | 'perSession' | 'sessionMinutes'> & {
  current: number;
  targetDate?: string;
};

interface TrackerStore {
  trackers: Tracker[];
  addTracker: (input: TrackerInput, today: string) => Tracker;
  updateTracker: (id: string, updates: Partial<Omit<Tracker, 'id' | 'logs' | 'current'>>) => void;
  deleteTracker: (id: string) => void;
  logProgress: (id: string, amount: number, date: string, dailyItemId?: string) => void;
  setProgress: (id: string, value: number, date: string) => void;
  /** Reverse the progress a ticked-off session logged (when it's un-ticked). */
  undoSessionLog: (dailyItemId: string) => void;
  importData: (data: { trackers?: Tracker[] }) => void;
}

const round = (n: number) => Math.round(n * 100) / 100;

function applyLog(t: Tracker, amount: number, date: string, dailyItemId?: string): Tracker {
  const current = round(Math.min(t.total, Math.max(0, t.current + amount)));
  const delta = round(current - t.current);
  if (delta === 0 && !dailyItemId) return t;
  const done = current >= t.total;
  return {
    ...t,
    current,
    logs: [...t.logs, { id: generateId('log'), date, amount: delta, dailyItemId }],
    updatedAt: new Date().toISOString(),
    completedAt: done ? (t.completedAt ?? new Date().toISOString()) : undefined,
  };
}

export const useTrackerStore = create<TrackerStore>()(
  persist(
    (set) => ({
      trackers: [],

      addTracker: (input, today) => {
        const now = new Date().toISOString();
        const total = Math.max(1, input.total);
        const current = Math.min(total, Math.max(0, input.current));
        const tracker: Tracker = {
          id: generateId('trk'),
          title: input.title.trim(),
          kind: input.kind,
          unit: input.unit.trim() || 'steps',
          total,
          startValue: current,
          current,
          perSession: Math.max(0.01, input.perSession),
          sessionMinutes: Math.max(5, input.sessionMinutes),
          startDate: today,
          targetDate: input.targetDate || undefined,
          createdAt: now,
          updatedAt: now,
          completedAt: current >= total ? now : undefined,
          logs: [],
        };
        set((s) => ({ trackers: [...s.trackers, tracker] }));
        return tracker;
      },

      updateTracker: (id, updates) => {
        set((s) => ({
          trackers: s.trackers.map((t) => {
            if (t.id !== id) return t;
            const next = { ...t, ...updates, updatedAt: new Date().toISOString() };
            next.current = Math.min(next.total, next.current);
            next.completedAt = next.current >= next.total ? (t.completedAt ?? next.updatedAt) : undefined;
            return next;
          }),
        }));
      },

      deleteTracker: (id) => set((s) => ({ trackers: s.trackers.filter((t) => t.id !== id) })),

      logProgress: (id, amount, date, dailyItemId) => {
        set((s) => ({ trackers: s.trackers.map((t) => (t.id === id ? applyLog(t, amount, date, dailyItemId) : t)) }));
      },

      setProgress: (id, value, date) => {
        set((s) => ({ trackers: s.trackers.map((t) => (t.id === id ? applyLog(t, value - t.current, date) : t)) }));
      },

      undoSessionLog: (dailyItemId) => {
        set((s) => ({
          trackers: s.trackers.map((t) => {
            const log = t.logs.find((l) => l.dailyItemId === dailyItemId);
            if (!log) return t;
            const current = round(Math.min(t.total, Math.max(0, t.current - log.amount)));
            return {
              ...t,
              current,
              logs: t.logs.filter((l) => l !== log),
              updatedAt: new Date().toISOString(),
              completedAt: current >= t.total ? t.completedAt : undefined,
            };
          }),
        }));
      },

      importData: (data) => {
        if (Array.isArray(data.trackers)) set({ trackers: data.trackers });
      },
    }),
    { name: 'gtd-ongoing' },
  ),
);
