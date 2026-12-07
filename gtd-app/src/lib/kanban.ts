/**
 * Kanban view of Next Actions.
 *
 *   Backlog → Ready → In Progress → Done
 *
 * "In Progress" is today's GTD Ivy Lee list, so it shares the 6-a-day limit and
 * moving a card there plans it for today. Moves go through the same cross-store
 * helpers as the rest of the app, so GTD and Ivy Lee never disagree.
 */
import type { GTDItem } from '../types';
import { activeForDay, itemsForDay, DAILY_LIMIT, useDailyStore, type DailyItem } from '../store/dailyStore';
import { useGTDStore } from '../store/gtdStore';
import { completeNextAction, completePriority, dayIsFull, planNextAction, undoPriority, unplanPriority } from './tasks';
import { daysBetween, isoToDayKey } from './dates';

export type Column = 'backlog' | 'ready' | 'progress' | 'done';

export const COLUMNS: Column[] = ['backlog', 'ready', 'progress', 'done'];

/** How far back the Done column looks. */
export const DONE_WINDOW_DAYS = 7;

export interface Card {
  /** Unique across the board: `g:<gtdId>` or `d:<dailyId>`. */
  key: string;
  column: Column;
  title: string;
  gtd?: GTDItem;
  /** Today's Ivy Lee entry (In Progress), or the done entry (Done). */
  daily?: DailyItem;
  /** Already planned for a later day (e.g. tomorrow, from the Evening Shutdown). */
  plannedFor?: string;
}

export interface Board {
  columns: Record<Column, Card[]>;
  /** Today's Ivy Lee slots used (active + done today) — the cap is DAILY_LIMIT. */
  slotsUsed: number;
  slotsLeft: number;
}

export function buildBoard(gtdItems: GTDItem[], daily: DailyItem[], today: string): Board {
  const byId = new Map(gtdItems.map((g) => [g.id, g]));
  const progress = activeForDay(daily, today);
  const inProgress = new Set(progress.map((d) => d.gtdItemId).filter(Boolean));
  const futurePlan = new Map(
    daily.filter((d) => d.status === 'active' && d.date > today && d.gtdItemId).map((d) => [d.gtdItemId!, d.date])
  );

  const columns: Record<Column, Card[]> = { backlog: [], ready: [], progress: [], done: [] };

  for (const d of progress) {
    columns.progress.push({ key: `d:${d.id}`, column: 'progress', title: d.title, daily: d, gtd: d.gtdItemId ? byId.get(d.gtdItemId) : undefined });
  }

  for (const g of gtdItems) {
    if (g.status !== 'next-action' || inProgress.has(g.id)) continue;
    const plannedFor = futurePlan.get(g.id);
    const column: Column = g.ready || plannedFor ? 'ready' : 'backlog';
    columns[column].push({ key: `g:${g.id}`, column, title: g.title, gtd: g, plannedFor });
  }
  // Ready: whatever's been ready longest first. Backlog: oldest first, like the list.
  columns.ready.sort((a, b) => (a.gtd!.updatedAt ?? '').localeCompare(b.gtd!.updatedAt ?? ''));
  columns.backlog.sort((a, b) => a.gtd!.createdAt.localeCompare(b.gtd!.createdAt));

  const recent = (iso?: string) => Boolean(iso) && daysBetween(isoToDayKey(iso!), today) < DONE_WINDOW_DAYS;
  const doneDaily = new Map(daily.filter((d) => d.status === 'done' && d.gtdItemId).map((d) => [d.gtdItemId!, d]));
  for (const g of gtdItems) {
    if (g.status === 'done' && recent(g.completedAt)) {
      columns.done.push({ key: `g:${g.id}`, column: 'done', title: g.title, gtd: g, daily: doneDaily.get(g.id) });
    }
  }
  // Ivy Lee priorities with no GTD link (rare) still show up when finished.
  for (const d of daily) {
    if (d.status === 'done' && !d.gtdItemId && recent(d.completedAt)) {
      columns.done.push({ key: `d:${d.id}`, column: 'done', title: d.title, daily: d });
    }
  }
  columns.done.sort((a, b) =>
    (b.gtd?.completedAt ?? b.daily?.completedAt ?? '').localeCompare(a.gtd?.completedAt ?? a.daily?.completedAt ?? '')
  );

  const slotsUsed = itemsForDay(daily, today).length;
  return { columns, slotsUsed, slotsLeft: Math.max(0, DAILY_LIMIT - slotsUsed) };
}

export type MoveResult = { ok: true } | { ok: false; reason: string };

const FULL: MoveResult = { ok: false, reason: `Today's Ivy Lee list is full (${DAILY_LIMIT}). Finish or move something out first.` };

function setReady(gtdId: string | undefined, ready: boolean) {
  if (gtdId) useGTDStore.getState().updateItem(gtdId, { ready });
}

/** Put a Next Action into today's list — reusing a future-day plan if there is one. */
function startToday(gtdId: string, today: string): MoveResult {
  if (dayIsFull(today)) return FULL;
  const future = useDailyStore
    .getState()
    .items.find((d) => d.gtdItemId === gtdId && d.status === 'active' && d.date > today);
  if (future) useDailyStore.getState().moveToDate(future.id, today);
  else if (!planNextAction(gtdId, today)) return FULL;
  setReady(gtdId, true);
  return { ok: true };
}

/** Move a card to another column. Every move keeps GTD and GTD Ivy Lee in sync. */
export function moveCard(card: Card, to: Column, today: string): MoveResult {
  if (card.column === to) return { ok: true };
  const gtdId = card.gtd?.id;

  switch (card.column) {
    case 'progress': {
      const dailyId = card.daily!.id;
      if (to === 'done') completePriority(dailyId);
      else {
        unplanPriority(dailyId);
        setReady(gtdId, to === 'ready');
      }
      return { ok: true };
    }

    case 'backlog':
    case 'ready': {
      if (!gtdId) return { ok: true };
      if (to === 'progress') return startToday(gtdId, today);
      if (to === 'done') {
        completeNextAction(gtdId);
        return { ok: true };
      }
      // Sending something back to Backlog also takes it off a later day's list.
      if (to === 'backlog' && card.plannedFor) {
        const future = useDailyStore
          .getState()
          .items.find((d) => d.gtdItemId === gtdId && d.status === 'active' && d.date > today);
        if (future) unplanPriority(future.id);
      }
      setReady(gtdId, to === 'ready');
      return { ok: true };
    }

    case 'done': {
      const doneToday = card.daily && card.daily.status === 'done' && card.daily.date === today ? card.daily : undefined;
      if (to === 'progress') {
        // Reopening today's priority restores both sides and keeps its slot.
        if (doneToday) {
          undoPriority(doneToday.id);
          setReady(gtdId, true);
          return { ok: true };
        }
        if (!gtdId) return { ok: false, reason: 'This priority can only go back to In Progress on the day it was done.' };
        if (dayIsFull(today)) return FULL;
        reopen(gtdId);
        return startToday(gtdId, today);
      }
      if (!gtdId) return { ok: false, reason: 'This priority isn’t linked to a Next Action, so it can only go back to In Progress.' };
      if (doneToday) {
        undoPriority(doneToday.id);
        unplanPriority(doneToday.id);
      } else reopen(gtdId);
      setReady(gtdId, to === 'ready');
      return { ok: true };
    }
  }
}

function reopen(gtdId: string) {
  useGTDStore.getState().updateItem(gtdId, { status: 'next-action', completedAt: undefined });
}
