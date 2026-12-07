import { useGTDStore } from '../store/gtdStore';
import { useDailyStore, activeForDay } from '../store/dailyStore';
import { useWeekStore, weekState, type WeekDraft, type WeekState } from '../store/weekStore';
import { useToday } from './useNow';
import type { GTDItem } from '../types';

export function useWeek(): WeekState & { today: string } {
  const today = useToday();
  const plans = useWeekStore((s) => s.plans);
  return { ...weekState(plans, today), today };
}

export type TaskState = 'done' | 'progress' | 'planned' | 'ready' | 'backlog' | 'elsewhere' | 'missing';

/** Where each of the week's top tasks currently is. */
export function useTaskState() {
  const items = useGTDStore((s) => s.items);
  const daily = useDailyStore((s) => s.items);
  const today = useToday();
  return (id: string): { item?: GTDItem; state: TaskState } => {
    const item = items.find((i) => i.id === id);
    if (!item || item.status === 'trash') return { item, state: 'missing' };
    if (item.status === 'done') return { item, state: 'done' };
    if (item.status !== 'next-action') return { item, state: 'elsewhere' };
    if (activeForDay(daily, today).some((d) => d.gtdItemId === id)) return { item, state: 'progress' };
    if (daily.some((d) => d.gtdItemId === id && d.status === 'active')) return { item, state: 'planned' };
    return { item, state: item.ready ? 'ready' : 'backlog' };
  };
}

/**
 * Where a week editor starts: the running week's goal and tasks, or — for a new
 * week — a blank goal with last week's unfinished top tasks carried over.
 */
export function useWeekDraftStart(fresh: boolean): { draft: WeekDraft; creating: boolean } {
  const week = useWeek();
  const taskState = useTaskState();
  const creating = fresh || week.status !== 'active';
  if (!creating && week.plan) return { creating, draft: { goal: week.plan.goal, topTaskIds: week.plan.topTaskIds } };
  const carry = (week.plan?.topTaskIds ?? []).filter((id) => {
    const s = taskState(id).state;
    return s !== 'done' && s !== 'missing' && s !== 'elsewhere';
  });
  return { creating, draft: { goal: '', topTaskIds: carry } };
}

