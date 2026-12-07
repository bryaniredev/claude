import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { generateId } from '../lib/dates';

/**
 * Device sync settings and bookkeeping. Kept on this device only — never
 * exported, never uploaded.
 */

export type DeviceRole = 'main' | 'companion';

export interface SyncConfig {
  gistId: string;
  token: string;
  /** AES key derived from the passphrase (the passphrase itself isn't stored). */
  key: string;
  salt: string;
  deviceName: string;
  role: DeviceRole;
}

interface SyncStore {
  deviceId: string;
  config?: SyncConfig;
  /** When each synced thing last changed on this device or was taken from the other: 'd:<id>', 'day:<date>', 'hd:<id>', 'hc:<id>:<date>'. */
  stamps: Record<string, string>;
  /** Keys whose thing was deleted (a priority taken off the list, a habit deleted). */
  deleted: string[];
  lastSyncAt?: string;
  lastError?: string;
  /** Who wrote the copy we last pulled. */
  lastRemote?: { by: string; at: string };
  syncing: boolean;
  /** Bumped on every local change, so the watcher can push soon after. */
  localRev: number;

  setConfig: (config?: SyncConfig) => void;
  setRole: (role: DeviceRole) => void;
  setDeviceName: (name: string) => void;
  setStatus: (s: Partial<Pick<SyncStore, 'lastSyncAt' | 'lastError' | 'lastRemote' | 'syncing'>>) => void;
  setBook: (stamps: Record<string, string>, deleted: string[], local: boolean) => void;
}

export const useSyncStore = create<SyncStore>()(
  persist(
    (set) => ({
      deviceId: generateId('dev'),
      stamps: {},
      deleted: [],
      syncing: false,
      localRev: 0,

      setConfig: (config) =>
        set(config ? { config, lastError: undefined } : { config: undefined, lastError: undefined, lastSyncAt: undefined, lastRemote: undefined, stamps: {}, deleted: [] }),
      setRole: (role) => set((s) => (s.config ? { config: { ...s.config, role } } : s)),
      setDeviceName: (deviceName) => set((s) => (s.config ? { config: { ...s.config, deviceName } } : s)),
      setStatus: (status) => set(status),
      setBook: (stamps, deleted, local) => set((s) => ({ stamps, deleted, localRev: local ? s.localRev + 1 : s.localRev })),
    }),
    {
      name: 'gtd-sync',
      partialize: ({ deviceId, config, stamps, deleted, lastSyncAt, lastError, lastRemote }) => ({
        deviceId,
        config,
        stamps,
        deleted,
        lastSyncAt,
        lastError,
        lastRemote,
      }),
    },
  ),
);

export function guessDeviceName(): string {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'PC';
  return 'This device';
}
