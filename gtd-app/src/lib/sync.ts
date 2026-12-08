/**
 * Device sync for GTD Ivy Lee and habits.
 *
 * What's shared: today's (and recent) Ivy Lee priorities, day logs and habit
 * check-ins. Everything else stays on its device. Each change is stamped with
 * when it happened; when the two copies disagree, the newer change wins.
 *
 * Changes that arrive from the other device are applied the same way a tap
 * would be, so the rest of this device updates too: ticking a priority off on
 * the phone completes its Next Action on the iPad, logs Ongoing progress, etc.
 */
import { useDailyStore, type DailyItem, type DayLog } from '../store/dailyStore';
import { useHabitStore, type Habit } from '../store/habitStore';
import { useGTDStore } from '../store/gtdStore';
import { useTrackerStore, type Tracker } from '../store/trackerStore';
import { useSyncStore, type DeviceRole, type SyncConfig } from '../store/syncStore';
import { createRemote, deriveKey, newSalt, open, readEnvelope, readRemote, seal, SyncError, writeRemote } from './syncTransport';
import { isoToDayKey, shiftDay, todayKey } from './dates';
import type { GTDItem } from '../types';

export interface SyncDoc {
  v: 1;
  savedAt: string;
  savedBy: { id: string; name: string };
  stamps: Record<string, string>;
  deleted: string[];
  daily: { items: DailyItem[]; days: Record<string, DayLog>; repairs: string[] };
  habits: Habit[];
  /** Ongoing trackers (audiobooks, courses…). Added later — older copies may not have it. */
  trackers?: Tracker[];
}

/** Finished priorities older than this aren't shared (they stay on each device). */
const KEEP_DAYS = 21;
const STAMP_DAYS = 45;

// ─── Change tracking ─────────────────────────────────────────────────────────

let applying = false;
let tracking = false;

function same(a: unknown, b: unknown): boolean {
  return a === b || stable(a) === stable(b);
}

/** JSON with object keys sorted, so equal content always compares equal. */
function stable(v: unknown): string {
  return JSON.stringify(v, (_k, val) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : val,
  );
}

function mark(changed: string[], removed: string[]) {
  if (!changed.length && !removed.length) return;
  const s = useSyncStore.getState();
  if (!s.config) return;
  const now = new Date().toISOString();
  const stamps = { ...s.stamps };
  const del = new Set(s.deleted);
  for (const k of changed) {
    stamps[k] = now;
    del.delete(k);
  }
  for (const k of removed) {
    stamps[k] = now;
    del.add(k);
  }
  s.setBook(stamps, [...del], true);
}

function trackerDef(t: Tracker) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { logs, current, completedAt, updatedAt, ...def } = t;
  return def;
}

function habitDef(h: Habit) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { checkIns, rests, repairs, ...def } = h;
  return def;
}

/** Start stamping local changes. Safe to call more than once. */
export function initSyncTracking() {
  if (tracking) return;
  tracking = true;

  useDailyStore.subscribe((next, prev) => {
    if (applying) return;
    const changed: string[] = [];
    const removed: string[] = [];
    if (next.items !== prev.items) {
      const before = new Map(prev.items.map((i) => [i.id, i]));
      const ids = new Set<string>();
      for (const i of next.items) {
        ids.add(i.id);
        const p = before.get(i.id);
        if (!p || (p !== i && !same(p, i))) changed.push(`d:${i.id}`);
      }
      for (const p of prev.items) if (!ids.has(p.id)) removed.push(`d:${p.id}`);
    }
    if (next.days !== prev.days) {
      for (const [k, d] of Object.entries(next.days)) if (prev.days[k] !== d && !same(prev.days[k], d)) changed.push(`day:${k}`);
    }
    mark(changed, removed);
  });

  useTrackerStore.subscribe((next, prev) => {
    if (applying || next.trackers === prev.trackers) return;
    const changed: string[] = [];
    const removed: string[] = [];
    const before = new Map(prev.trackers.map((t) => [t.id, t]));
    const ids = new Set<string>();
    for (const t of next.trackers) {
      ids.add(t.id);
      const p = before.get(t.id);
      if (!p) {
        changed.push(`tk:${t.id}`, ...t.logs.map((l) => `tl:${l.id}`));
        continue;
      }
      if (p === t) continue;
      if (!same(trackerDef(p), trackerDef(t))) changed.push(`tk:${t.id}`);
      const a = new Set(p.logs.map((l) => l.id));
      const b = new Set(t.logs.map((l) => l.id));
      for (const id of b) if (!a.has(id)) changed.push(`tl:${id}`);
      for (const id of a) if (!b.has(id)) removed.push(`tl:${id}`);
    }
    for (const p of prev.trackers) if (!ids.has(p.id)) removed.push(`tk:${p.id}`);
    mark(changed, removed);
  });

  useHabitStore.subscribe((next, prev) => {
    if (applying || next.habits === prev.habits) return;
    const changed: string[] = [];
    const removed: string[] = [];
    const before = new Map(prev.habits.map((h) => [h.id, h]));
    const ids = new Set<string>();
    for (const h of next.habits) {
      ids.add(h.id);
      const p = before.get(h.id);
      if (!p) {
        changed.push(`hd:${h.id}`, ...h.checkIns.map((d) => `hc:${h.id}:${d}`));
        continue;
      }
      if (p === h) continue;
      if (!same(habitDef(p), habitDef(h))) changed.push(`hd:${h.id}`);
      const a = new Set(p.checkIns);
      const b = new Set(h.checkIns);
      for (const d of b) if (!a.has(d)) changed.push(`hc:${h.id}:${d}`);
      for (const d of a) if (!b.has(d)) changed.push(`hc:${h.id}:${d}`);
    }
    for (const p of prev.habits) if (!ids.has(p.id)) removed.push(`hd:${p.id}`);
    mark(changed, removed);
  });
}

// ─── Building and applying the shared copy ───────────────────────────────────

function buildDoc(cfg: Pick<SyncConfig, 'deviceName'>, deviceId: string): SyncDoc {
  const today = todayKey();
  const cutoff = shiftDay(today, -KEEP_DAYS);
  const stampCut = shiftDay(today, -STAMP_DAYS);
  const d = useDailyStore.getState();
  const s = useSyncStore.getState();
  const stamps = Object.fromEntries(Object.entries(s.stamps).filter(([, v]) => v.slice(0, 10) >= stampCut));
  return {
    v: 1,
    savedAt: new Date().toISOString(),
    savedBy: { id: deviceId, name: cfg.deviceName },
    stamps,
    deleted: s.deleted.filter((k) => k in stamps),
    daily: {
      items: d.items.filter((i) => i.status === 'active' || i.date >= cutoff),
      days: Object.fromEntries(Object.entries(d.days).filter(([k]) => k >= cutoff)),
      repairs: d.repairs,
    },
    habits: useHabitStore.getState().habits,
    trackers: useTrackerStore.getState().trackers,
  };
}

const content = (doc: SyncDoc) =>
  stable({
    stamps: doc.stamps,
    deleted: [...doc.deleted].sort(),
    items: [...doc.daily.items].sort((a, b) => a.id.localeCompare(b.id)),
    days: doc.daily.days,
    repairs: [...doc.daily.repairs].sort(),
    habits: [...doc.habits].sort((a, b) => a.id.localeCompare(b.id)).map((h) => ({ ...h, checkIns: [...h.checkIns].sort() })),
    // Timestamps each device sets for itself are left out, so they can't make the two copies look different forever.
    trackers: [...(doc.trackers ?? [])]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((t) => ({ ...trackerDef(t), current: t.current, done: Boolean(t.completedAt), logs: [...t.logs].sort((a, b) => a.id.localeCompare(b.id)) })),
  });

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])].sort();

/** What tapping this change on the other device should do to the rest of this one. */
function knockOn(local: DailyItem | undefined, remote: DailyItem, role: DeviceRole) {
  const gtd = useGTDStore.getState();
  const becameDone = remote.status === 'done' && local?.status !== 'done';
  const reopened = remote.status === 'active' && local?.status === 'done';

  if (remote.gtdItemId) {
    const linked = gtd.items.find((g) => g.id === remote.gtdItemId);
    if (!linked && role === 'main') {
      // A priority typed on the other device becomes a Next Action here, like it would have on this device.
      const now = new Date().toISOString();
      const item: GTDItem = {
        id: remote.gtdItemId,
        title: remote.title,
        notes: '',
        status: remote.status === 'done' ? 'done' : 'next-action',
        createdAt: remote.createdAt,
        updatedAt: now,
        completedAt: remote.status === 'done' ? remote.completedAt : undefined,
        timeEstimate: remote.estimateMinutes,
      };
      useGTDStore.setState((s) => ({ items: [...s.items, item] }));
    } else if (linked) {
      if (becameDone && linked.status !== 'done') gtd.completeItem(linked.id);
      if (reopened && linked.status === 'done') gtd.updateItem(linked.id, { status: 'next-action', completedAt: undefined });
      if (local && remote.title !== local.title && linked.title === local.title) gtd.updateItem(linked.id, { title: remote.title });
      if (local && remote.estimateMinutes !== local.estimateMinutes) gtd.updateItem(linked.id, { timeEstimate: remote.estimateMinutes });
    }
  }

  if (remote.trackerId) {
    const trackers = useTrackerStore.getState();
    const t = trackers.trackers.find((x) => x.id === remote.trackerId);
    if (t && becameDone && !t.logs.some((l) => l.dailyItemId === remote.id))
      trackers.logProgress(t.id, t.perSession, remote.completedAt ? isoToDayKey(remote.completedAt) : todayKey(), remote.id);
    if (t && reopened) trackers.undoSessionLog(remote.id);
  }
}

/** Merge the other device's copy into this one. Returns true if anything here changed. */
export function applyRemote(doc: SyncDoc, role: DeviceRole): boolean {
  const s = useSyncStore.getState();
  const L = { ...s.stamps };
  const del = new Set(s.deleted);
  const R = doc.stamps ?? {};
  const rdel = new Set(doc.deleted ?? []);
  const remoteWins = (k: string) => Boolean(R[k]) && (!L[k] || R[k] > L[k]);
  const adopt = (k: string) => {
    if (R[k]) L[k] = R[k];
    if (rdel.has(k)) del.add(k);
    else del.delete(k);
  };
  let changed = false;
  const effects: Array<() => void> = [];

  applying = true;
  try {
    // Priorities
    const daily = useDailyStore.getState();
    let items = [...daily.items];
    const at = new Map(items.map((i, n) => [i.id, n]));
    for (const r of doc.daily?.items ?? []) {
      const k = `d:${r.id}`;
      const n = at.get(r.id);
      const l = n === undefined ? undefined : items[n];
      // Same instant on both devices (rare): pick the same winner on both sides so they settle.
      const tie = Boolean(l) && Boolean(R[k]) && R[k] === L[k] && stable(r) > stable(l);
      const take = l ? (remoteWins(k) || tie) && !same(l, r) : !del.has(k) || remoteWins(k);
      if (!take) continue;
      effects.push(() => knockOn(l, r, role));
      if (n !== undefined) items[n] = r;
      else {
        at.set(r.id, items.length);
        items.push(r);
      }
      adopt(k);
      changed = true;
    }
    const removedIds = new Set<string>();
    for (const k of rdel) {
      if (!k.startsWith('d:') || !remoteWins(k)) continue;
      const id = k.slice(2);
      if (at.has(id)) {
        removedIds.add(id);
        changed = true;
      }
      adopt(k);
    }
    if (removedIds.size) items = items.filter((i) => !removedIds.has(i.id));

    // Day logs (shutdown, rest days, who was planned)
    const days = { ...daily.days };
    for (const [date, rd] of Object.entries(doc.daily?.days ?? {})) {
      const k = `day:${date}`;
      const ld = days[date];
      const base = !ld || remoteWins(k) ? rd : ld;
      const merged: DayLog = {
        ...base,
        plannedIds: union(ld?.plannedIds ?? [], rd.plannedIds).filter((id) => !removedIds.has(id)),
      };
      if (!same(merged, ld)) {
        days[date] = merged;
        changed = true;
      }
      if (remoteWins(k)) adopt(k);
    }
    const repairs = union(daily.repairs, doc.daily?.repairs ?? []);
    if (changed || repairs.length !== daily.repairs.length) useDailyStore.setState({ items, days, repairs });

    // Habits
    const habits = useHabitStore.getState().habits;
    const out = [...habits];
    const hAt = new Map(out.map((h, n) => [h.id, n]));
    let habitsChanged = false;
    for (const rh of doc.habits ?? []) {
      const kd = `hd:${rh.id}`;
      const n = hAt.get(rh.id);
      if (n === undefined) {
        if (del.has(kd) && !remoteWins(kd)) continue;
        out.push(rh);
        adopt(kd);
        for (const d of rh.checkIns) adopt(`hc:${rh.id}:${d}`);
        habitsChanged = true;
        continue;
      }
      const lh = out[n];
      let next: Habit = lh;
      if (remoteWins(kd)) {
        next = { ...rh, checkIns: lh.checkIns, rests: lh.rests, repairs: lh.repairs };
        adopt(kd);
      }
      const prefix = `hc:${rh.id}:`;
      const dates = new Set([...lh.checkIns, ...rh.checkIns, ...Object.keys(R).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))]);
      const ci = new Set(lh.checkIns);
      for (const d of dates) {
        const k = prefix + d;
        const inRemote = rh.checkIns.includes(d);
        if (remoteWins(k)) {
          if (inRemote) ci.add(d);
          else ci.delete(d);
          adopt(k);
        } else if (!L[k] && !R[k] && inRemote) ci.add(d);
      }
      next = { ...next, checkIns: [...ci].sort(), rests: union(lh.rests, rh.rests), repairs: union(lh.repairs, rh.repairs) };
      if (!same(next, lh)) {
        out[n] = next;
        habitsChanged = true;
      }
    }
    const goneHabits = [...rdel].filter((k) => k.startsWith('hd:') && remoteWins(k));
    goneHabits.forEach(adopt);
    const final = goneHabits.length ? out.filter((h) => !goneHabits.includes(`hd:${h.id}`)) : out;
    if (habitsChanged || final.length !== out.length) {
      useHabitStore.setState({ habits: final });
      changed = true;
    }

    // Ongoing trackers — before the knock-on effects, so a session ticked on the other
    // device isn't logged twice.
    if (doc.trackers) {
      const local = useTrackerStore.getState().trackers;
      const tOut = [...local];
      const tAt = new Map(tOut.map((t, n) => [t.id, n]));
      let trackersChanged = false;
      const goneLogs = new Set([...rdel].filter((k) => k.startsWith('tl:') && remoteWins(k)).map((k) => k.slice(3)));
      for (const rt of doc.trackers) {
        const kd = `tk:${rt.id}`;
        const n = tAt.get(rt.id);
        if (n === undefined) {
          if (del.has(kd) && !remoteWins(kd)) continue;
          tOut.push(rt);
          adopt(kd);
          rt.logs.forEach((l) => adopt(`tl:${l.id}`));
          trackersChanged = true;
          continue;
        }
        const lt = tOut[n];
        let next: Tracker = lt;
        if (remoteWins(kd)) {
          next = { ...rt, logs: lt.logs, current: lt.current, completedAt: lt.completedAt };
          adopt(kd);
        }
        // Progress logs: union by id, minus ones undone on the other device.
        const have = new Set(lt.logs.map((l) => l.id));
        const added = rt.logs.filter((l) => !have.has(l.id) && !(del.has(`tl:${l.id}`) && !remoteWins(`tl:${l.id}`)));
        const removedLogs = lt.logs.filter((l) => goneLogs.has(l.id));
        added.forEach((l) => adopt(`tl:${l.id}`));
        removedLogs.forEach((l) => adopt(`tl:${l.id}`));
        if (added.length || removedLogs.length) {
          const delta = added.reduce((a, l) => a + l.amount, 0) - removedLogs.reduce((a, l) => a + l.amount, 0);
          const current = Math.round(Math.min(next.total, Math.max(0, next.current + delta)) * 100) / 100;
          next = {
            ...next,
            current,
            logs: [...lt.logs.filter((l) => !goneLogs.has(l.id)), ...added].sort((a, b) => a.date.localeCompare(b.date)),
            completedAt: current >= next.total ? (next.completedAt ?? new Date().toISOString()) : undefined,
          };
        } else if (next !== lt) {
          const current = Math.min(next.total, next.current);
          next = { ...next, current, completedAt: current >= next.total ? (next.completedAt ?? new Date().toISOString()) : undefined };
        }
        if (!same(next, lt)) {
          tOut[n] = next;
          trackersChanged = true;
        }
      }
      const goneTrackers = [...rdel].filter((k) => k.startsWith('tk:') && remoteWins(k));
      goneTrackers.forEach(adopt);
      const finalTrackers = goneTrackers.length ? tOut.filter((t) => !goneTrackers.includes(`tk:${t.id}`)) : tOut;
      if (trackersChanged || finalTrackers.length !== tOut.length) {
        useTrackerStore.setState({ trackers: finalTrackers });
        changed = true;
      }
    }

    effects.forEach((f) => f());
  } finally {
    applying = false;
  }
  s.setBook(L, [...del], false);
  return changed;
}

// ─── Running a sync ──────────────────────────────────────────────────────────

let running: Promise<void> | null = null;
let again = false;

/** Pull, merge, push. Overlapping calls are folded into one extra round. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function syncOnce() {
  const st = useSyncStore.getState();
  const cfg = st.config;
  if (!cfg) return;
  st.setStatus({ syncing: true });
  try {
    const text = await readRemote(cfg.token, cfg.gistId);
    const remote = text ? await open<SyncDoc>(cfg.key, text) : null;
    if (remote) applyRemote(remote, cfg.role);
    const local = buildDoc(cfg, st.deviceId);
    useSyncStore.getState().setBook(local.stamps, local.deleted, false);
    if (!remote || content(remote) !== content(local)) {
      await writeRemote(cfg.token, cfg.gistId, await seal(cfg.key, cfg.salt, local));
    }
    useSyncStore.getState().setStatus({
      syncing: false,
      lastSyncAt: new Date().toISOString(),
      lastError: undefined,
      lastRemote: remote && remote.savedBy.id !== st.deviceId ? { by: remote.savedBy.name, at: remote.savedAt } : useSyncStore.getState().lastRemote,
    });
  } catch (e) {
    useSyncStore.getState().setStatus({ syncing: false, lastError: e instanceof Error ? e.message : String(e) });
  }
}

// ─── Pairing ─────────────────────────────────────────────────────────────────

/** First device: create the encrypted copy. Returns the Sync ID to type on the other device. */
export async function setUpSync(input: { token: string; passphrase: string; deviceName: string; role: DeviceRole }): Promise<string> {
  const salt = newSalt();
  const key = await deriveKey(input.passphrase, salt);
  const deviceId = useSyncStore.getState().deviceId;
  const doc = buildDoc({ deviceName: input.deviceName }, deviceId);
  const gistId = await createRemote(input.token.trim(), await seal(key, salt, doc));
  useSyncStore.getState().setConfig({ gistId, token: input.token.trim(), key, salt, deviceName: input.deviceName, role: input.role });
  void syncNow();
  return gistId;
}

/** Accepts the bare Sync ID or a pasted gist URL. */
export function parseSyncId(text: string): string {
  const t = text.trim().replace(/\/+$/, '');
  const m = t.match(/([0-9a-f]{20,})$/i);
  return m ? m[1] : t;
}

/** Second device: open the existing copy with the same passphrase. */
export async function joinSync(input: { token: string; syncId: string; passphrase: string; deviceName: string; role: DeviceRole }) {
  const token = input.token.trim();
  const gistId = parseSyncId(input.syncId);
  const text = await readRemote(token, gistId);
  if (!text) throw new SyncError('That gist has no sync file in it — check the Sync ID.', 'format');
  const env = readEnvelope(text);
  const key = await deriveKey(input.passphrase, env.kdf.salt, env.kdf.iterations);
  await open(key, text); // throws if the passphrase is wrong
  useSyncStore.getState().setConfig({ gistId, token, key, salt: env.kdf.salt, deviceName: input.deviceName, role: input.role });
  await syncNow();
}

export function disconnectSync() {
  useSyncStore.getState().setConfig(undefined);
}

initSyncTracking();
