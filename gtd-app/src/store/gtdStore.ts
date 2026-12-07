import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { GTDItem, Project, WeeklyReview, GTDStatus } from '../types';

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function now(): string {
  return new Date().toISOString();
}

const SEQ: GTDStatus[] = ['next-action', 'queued'];

/** A project's open actions, in the order they need doing. */
export function projectSequence(items: GTDItem[], projectId: string): GTDItem[] {
  return items
    .filter((i) => i.projectId === projectId && SEQ.includes(i.status))
    .sort(
      (a, b) =>
        (a.projectOrder ?? Number.MAX_SAFE_INTEGER) - (b.projectOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.createdAt.localeCompare(b.createdAt)
    );
}

/**
 * Projects run in sequence: only the first open action is a Next Action; the
 * rest wait as 'queued' until the ones before them are done. Returns the same
 * array when nothing needs to change.
 */
export function sequenceProjects(items: GTDItem[]): GTDItem[] {
  const want = new Map<string, GTDStatus>();
  const projectIds = new Set(items.filter((i) => i.projectId && SEQ.includes(i.status)).map((i) => i.projectId!));
  for (const pid of projectIds) projectSequence(items, pid).forEach((i, n) => want.set(i.id, n === 0 ? 'next-action' : 'queued'));
  let changed = false;
  const out = items.map((i) => {
    // A queued action whose project is gone becomes a normal Next Action.
    const status = want.get(i.id) ?? (i.status === 'queued' ? 'next-action' : i.status);
    if (status === i.status) return i;
    changed = true;
    return { ...i, status, updatedAt: now() };
  });
  return changed ? out : items;
}

interface GTDStore {
  items: GTDItem[];
  projects: Project[];
  weeklyReviews: WeeklyReview[];

  // Item actions
  addItem: (title: string, notes?: string) => GTDItem;
  updateItem: (id: string, updates: Partial<GTDItem>) => void;
  deleteItem: (id: string) => void;
  moveItem: (id: string, status: GTDStatus) => void;
  clarifyItem: (id: string, updates: Partial<GTDItem>) => void;
  completeItem: (id: string) => void;

  // Project actions
  addProject: (title: string, notes?: string, outcome?: string) => Project;
  updateProject: (id: string, updates: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  completeProject: (id: string) => void;
  /** Add a step to the end of a project's sequence. */
  addProjectAction: (projectId: string, title: string) => GTDItem;
  /** Set the order a project's open actions need doing in. */
  reorderProjectActions: (projectId: string, orderedIds: string[]) => void;

  // Weekly review
  addWeeklyReview: (notes: string) => WeeklyReview;
  getLastReview: () => WeeklyReview | undefined;

  // Data management
  importData: (data: { items: GTDItem[]; projects: Project[]; weeklyReviews: WeeklyReview[] }) => void;

  // Selectors
  getItemsByStatus: (status: GTDStatus) => GTDItem[];
  getItemsByProject: (projectId: string) => GTDItem[];
  getInboxCount: () => number;
}

export const useGTDStore = create<GTDStore>()(
  persist(
    (set, get) => ({
      items: [],
      projects: [],
      weeklyReviews: [],

      addItem: (title, notes = '') => {
        const item: GTDItem = {
          id: generateId(),
          title,
          notes,
          status: 'inbox',
          createdAt: now(),
          updatedAt: now(),
        };
        set((state) => ({ items: [...state.items, item] }));
        return item;
      },

      updateItem: (id, updates) => {
        set((state) => ({
          items: sequenceProjects(
            state.items.map((item) => (item.id === id ? { ...item, ...updates, updatedAt: now() } : item))
          ),
        }));
      },

      deleteItem: (id) => {
        set((state) => ({ items: sequenceProjects(state.items.filter((item) => item.id !== id)) }));
      },

      moveItem: (id, status) => {
        set((state) => ({
          items: sequenceProjects(
            state.items.map((item) => (item.id === id ? { ...item, status, updatedAt: now() } : item))
          ),
        }));
      },

      clarifyItem: (id, updates) => {
        set((state) => ({
          items: sequenceProjects(
            state.items.map((item) => (item.id === id ? { ...item, ...updates, updatedAt: now() } : item))
          ),
        }));
      },

      completeItem: (id) => {
        // Finishing a project step unlocks the next one.
        set((state) => ({
          items: sequenceProjects(
            state.items.map((item) =>
              item.id === id ? { ...item, status: 'done', completedAt: now(), updatedAt: now() } : item
            )
          ),
        }));
      },

      addProject: (title, notes = '', outcome = '') => {
        const project: Project = {
          id: generateId(),
          title,
          notes,
          outcome,
          status: 'active',
          createdAt: now(),
          updatedAt: now(),
        };
        set((state) => ({ projects: [...state.projects, project] }));
        return project;
      },

      updateProject: (id, updates) => {
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id ? { ...p, ...updates, updatedAt: now() } : p
          ),
        }));
      },

      deleteProject: (id) => {
        set((state) => ({
          projects: state.projects.filter((p) => p.id !== id),
          // Remove project linkage from items
          items: sequenceProjects(
            state.items.map((item) => (item.projectId === id ? { ...item, projectId: undefined } : item))
          ),
        }));
      },

      completeProject: (id) => {
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === id
              ? { ...p, status: 'completed', completedAt: now(), updatedAt: now() }
              : p
          ),
        }));
      },

      addWeeklyReview: (notes) => {
        const review: WeeklyReview = {
          id: generateId(),
          completedAt: now(),
          notes,
        };
        set((state) => ({ weeklyReviews: [...state.weeklyReviews, review] }));
        return review;
      },

      getLastReview: () => {
        const { weeklyReviews } = get();
        if (!weeklyReviews.length) return undefined;
        return [...weeklyReviews].sort((a, b) =>
          b.completedAt.localeCompare(a.completedAt)
        )[0];
      },

      getItemsByStatus: (status) => {
        return get().items.filter((item) => item.status === status);
      },

      getItemsByProject: (projectId) => {
        return get().items.filter(
          (item) => item.projectId === projectId && item.status !== 'done' && item.status !== 'trash'
        );
      },

      getInboxCount: () => {
        return get().items.filter((item) => item.status === 'inbox').length;
      },

      addProjectAction: (projectId, title) => {
        // Pin down the current order first, so the new step really goes last.
        const order = projectSequence(get().items, projectId).map((i) => i.id);
        const item: GTDItem = {
          id: generateId(),
          title,
          notes: '',
          status: 'queued',
          projectId,
          projectOrder: order.length,
          createdAt: now(),
          updatedAt: now(),
        };
        set((state) => ({
          items: sequenceProjects([
            ...state.items.map((i) => {
              const idx = order.indexOf(i.id);
              return idx !== -1 && i.projectOrder !== idx ? { ...i, projectOrder: idx } : i;
            }),
            item,
          ]),
        }));
        return get().items.find((i) => i.id === item.id)!;
      },

      reorderProjectActions: (projectId, orderedIds) => {
        set((state) => ({
          items: sequenceProjects(
            state.items.map((item) => {
              const idx = orderedIds.indexOf(item.id);
              return item.projectId === projectId && idx !== -1 && item.projectOrder !== idx
                ? { ...item, projectOrder: idx, updatedAt: now() }
                : item;
            })
          ),
        }));
      },

      importData: ({ items, projects, weeklyReviews }) => {
        set({ items: sequenceProjects(items), projects, weeklyReviews });
      },
    }),
    {
      name: 'lets-get-things-done',
      // Existing projects with several Next Actions become sequenced on load.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<GTDStore>;
        return { ...current, ...p, items: sequenceProjects(p.items ?? current.items) };
      },
    }
  )
);
