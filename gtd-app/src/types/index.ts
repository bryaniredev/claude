export type GTDStatus =
  | 'inbox'
  | 'next-action'
  /** A project step waiting for the ones before it to be done. */
  | 'queued'
  | 'project'
  | 'waiting-for'
  | 'someday-maybe'
  | 'reference'
  | 'calendar'
  | 'done'
  | 'trash';

export type EnergyLevel = 'low' | 'medium' | 'high';

export type ReviewFrequency = 'daily' | 'weekly';

export interface GTDItem {
  id: string;
  title: string;
  notes: string;
  status: GTDStatus;
  createdAt: string;
  updatedAt: string;

  // Next action context (@ contexts)
  context?: string;
  energyLevel?: EnergyLevel;
  timeEstimate?: number; // minutes

  // Project linkage
  projectId?: string;

  // Waiting For
  delegatedTo?: string;
  delegatedDate?: string;

  // Calendar / Scheduled
  scheduledDate?: string;

  // Reference tags
  tags?: string[];

  // Completion
  completedAt?: string;

  // Eisenhower matrix triage
  urgent?: boolean;
  important?: boolean;

  /** Kanban board: you've decided this Next Action can be worked on now (the "Ready" column). */
  ready?: boolean;

  /** Position within its project's sequence of actions (0 = first). */
  projectOrder?: number;
}

export interface Project {
  id: string;
  title: string;
  notes: string;
  outcome: string; // What does "done" look like?
  status: 'active' | 'completed' | 'someday-maybe';
  createdAt: string;
  updatedAt: string;
  completedAt?: string;

  // Horizons of Focus linkage
  goalId?: string;
  areaId?: string;
}

export interface WeeklyReview {
  id: string;
  completedAt: string;
  notes: string;
}

export type ViewType =
  | 'dashboard'
  | 'inbox'
  | 'next-actions'
  | 'projects'
  | 'waiting-for'
  | 'someday-maybe'
  | 'reference'
  | 'calendar'
  | 'weekly-review';

export const CONTEXTS = [
  '@home',
  '@office',
  '@computer',
  '@phone',
  '@errands',
  '@anywhere',
];

export const STATUS_META: Record<GTDStatus, { label: string; color: string }> = {
  inbox: { label: 'Inbox', color: 'blue' },
  'next-action': { label: 'Next Action', color: 'green' },
  queued: { label: 'Queued (project step)', color: 'purple' },
  project: { label: 'Project', color: 'purple' },
  'waiting-for': { label: 'Waiting For', color: 'amber' },
  'someday-maybe': { label: 'Someday/Maybe', color: 'gray' },
  reference: { label: 'Reference', color: 'teal' },
  calendar: { label: 'Calendar', color: 'red' },
  done: { label: 'Done', color: 'green' },
  trash: { label: 'Trash', color: 'gray' },
};
