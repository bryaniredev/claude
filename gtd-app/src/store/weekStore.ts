import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { daysBetween, generateId, shiftDay } from '../lib/dates';

/**
 * Weekly focus: one overarching goal for the week plus the top 3 Next Actions
 * you want finished "by this time next week". Each plan runs for 7 days from
 * the day it was set; plans are kept so past weeks can be looked back on.
 */

export const WEEK_TOP_LIMIT = 3;
export const WEEK_LENGTH_DAYS = 7;

export interface WeeklyPlan {
  id: string;
  /** Day the plan was set ('yyyy-MM-dd'). */
  startDate: string;
  /** startDate + 7 days — "the same time next week". */
  dueDate: string;
  goal: string;
  /** GTD item ids, in priority order. At most 3. */
  topTaskIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface WeekDraft {
  goal: string;
  topTaskIds: string[];
}

export type WeekStatus = 'none' | 'active' | 'due';

export interface WeekState {
  plan?: WeeklyPlan;
  status: WeekStatus;
  /** Days until the due date (0 = due today, negative = overdue). */
  daysLeft: number;
}

/** The most recent plan and whether it's still running. Pure, so the Guide can use it. */
export function weekState(plans: WeeklyPlan[], today: string): WeekState {
  const plan = [...plans].sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt))[0];
  if (!plan) return { status: 'none', daysLeft: 0 };
  const daysLeft = daysBetween(today, plan.dueDate);
  return { plan, status: daysLeft > 0 ? 'active' : 'due', daysLeft };
}

/** A running plan that still needs a goal or its top tasks. */
export function weekIncomplete(state: WeekState): boolean {
  return state.status !== 'active' || !state.plan?.goal.trim() || !state.plan.topTaskIds.length;
}

interface WeekStore {
  plans: WeeklyPlan[];
  /** Edit the running plan, or start a new 7-day plan if none is running (or `fresh` is set). */
  savePlan: (today: string, draft: WeekDraft, opts?: { fresh?: boolean }) => WeeklyPlan;
  /** Star / un-star a Next Action as one of this week's top 3. Returns false when the 3 are taken. */
  toggleTopTask: (today: string, gtdItemId: string) => boolean;
  importData: (data: { plans?: WeeklyPlan[] }) => void;
}

function clean(ids: string[]): string[] {
  return [...new Set(ids)].slice(0, WEEK_TOP_LIMIT);
}

export const useWeekStore = create<WeekStore>()(
  persist(
    (set, get) => ({
      plans: [],

      savePlan: (today, draft, opts) => {
        const now = new Date().toISOString();
        const { plan, status } = weekState(get().plans, today);
        if (plan && status === 'active' && !opts?.fresh) {
          const updated: WeeklyPlan = { ...plan, goal: draft.goal.trim(), topTaskIds: clean(draft.topTaskIds), updatedAt: now };
          set((s) => ({ plans: s.plans.map((p) => (p.id === plan.id ? updated : p)) }));
          return updated;
        }
        const created: WeeklyPlan = {
          id: generateId('week'),
          startDate: today,
          dueDate: shiftDay(today, WEEK_LENGTH_DAYS),
          goal: draft.goal.trim(),
          topTaskIds: clean(draft.topTaskIds),
          createdAt: now,
          updatedAt: now,
        };
        // Re-setting on the same day replaces that day's plan instead of stacking a duplicate.
        set((s) => ({ plans: [...s.plans.filter((p) => p.startDate !== today), created] }));
        return created;
      },

      toggleTopTask: (today, gtdItemId) => {
        const { plan, status } = weekState(get().plans, today);
        const running = plan && status === 'active' ? plan : undefined;
        const ids = running?.topTaskIds ?? [];
        if (ids.includes(gtdItemId)) {
          get().savePlan(today, { goal: running?.goal ?? '', topTaskIds: ids.filter((i) => i !== gtdItemId) });
          return true;
        }
        if (ids.length >= WEEK_TOP_LIMIT) return false;
        get().savePlan(today, { goal: running?.goal ?? '', topTaskIds: [...ids, gtdItemId] });
        return true;
      },

      importData: (data) => set({ plans: data.plans ?? [] }),
    }),
    { name: 'gtd-weekly-focus' }
  )
);
