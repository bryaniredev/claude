import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNowStrict } from 'date-fns';
import { Check, Cloud, CloudOff, Copy, ExternalLink, Lock, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import { useSyncStore, guessDeviceName, type DeviceRole } from '../store/syncStore';
import { disconnectSync, joinSync, setUpSync, syncNow } from '../lib/sync';
import { useNow } from '../hooks/useNow';

const TOKEN_URL =
  'https://github.com/settings/tokens/new?scopes=gist&description=Let%27s%20Get%20Things%20Done%20sync';

/** Keeps this device in step with the other one: on open, on return to the app, every 45s, and soon after a change. */
export function SyncWatcher() {
  const configured = useSyncStore((s) => Boolean(s.config));
  const localRev = useSyncStore((s) => s.localRev);

  useEffect(() => {
    if (!configured) return;
    void syncNow();
    const wake = () => {
      if (document.visibilityState === 'visible') void syncNow();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    const timer = window.setInterval(wake, 45_000);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
      window.clearInterval(timer);
    };
  }, [configured]);

  useEffect(() => {
    if (!configured || !localRev) return;
    const t = window.setTimeout(() => void syncNow(), 1200);
    return () => window.clearTimeout(t);
  }, [localRev, configured]);

  return null;
}

function ago(iso?: string) {
  return iso ? formatDistanceToNowStrict(new Date(iso), { addSuffix: true }) : 'never';
}

function shortAgo(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

/** Small status pill for the GTD Ivy Lee header. Tap to sync now. */
export function SyncChip() {
  const { config, syncing, lastSyncAt, lastError } = useSyncStore();
  useNow(30_000);
  if (!config)
    return (
      <Link to="/settings?sync=1" className="btn-secondary h-11 px-3 text-xs" title="See this list on your other device">
        <Cloud size={16} /> <span className="hidden sm:inline">Sync</span>
      </Link>
    );
  const label = syncing ? 'Syncing' : lastError ? 'Retry' : lastSyncAt ? shortAgo(lastSyncAt) : 'Sync';
  return (
    <button
      onClick={() => void syncNow()}
      className={`h-11 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 ${
        lastError && !syncing ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-gray-300 bg-white text-gray-600'
      }`}
      title={lastError ?? `Synced with your other device ${ago(lastSyncAt)} — tap to sync now`}
      aria-label={`Sync status: ${label}. Tap to sync now`}
    >
      {syncing ? <RefreshCw size={15} className="animate-spin" /> : lastError ? <CloudOff size={15} /> : <Cloud size={15} />}
      {label}
    </button>
  );
}

function RolePicker({ role, onChange }: { role: DeviceRole; onChange: (r: DeviceRole) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(
        [
          ['main', Tablet, 'Main device', 'Where your full GTD system lives. Priorities added on the other device become Next Actions here.'],
          ['companion', Smartphone, 'On the go', 'Just your Ivy Lee list, habits and Ongoing. Ticks, check-ins and progress flow back to the main device.'],
        ] as const
      ).map(([key, Icon, title, hint]) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`text-left p-3 rounded-xl border ${role === key ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}
        >
          <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
            <Icon size={15} /> {title}
          </span>
          <span className="block text-[11px] text-gray-500 mt-1 leading-snug">{hint}</span>
        </button>
      ))}
    </div>
  );
}

/** Settings panel: pair this device, or show the sync status. */
export function SyncSettings() {
  const { config, lastSyncAt, lastError, lastRemote, syncing, setRole, setDeviceName } = useSyncStore();
  const [mode, setMode] = useState<'idle' | 'setup' | 'join'>('idle');
  const [token, setToken] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [syncId, setSyncId] = useState('');
  const [name, setName] = useState(guessDeviceName());
  const [role, setRoleDraft] = useState<DeviceRole>('main');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  useNow(30_000);

  function start(m: 'setup' | 'join') {
    setMode(m);
    setRoleDraft(m === 'setup' ? (/iPhone|Android phone/.test(guessDeviceName()) ? 'companion' : 'main') : /iPad|Mac|PC/.test(guessDeviceName()) ? 'main' : 'companion');
    setError('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (pass.length < 8) return setError('Use a passphrase of at least 8 characters — longer is better.');
    if (mode === 'setup' && pass !== pass2) return setError('The two passphrases don’t match.');
    setBusy(true);
    try {
      if (mode === 'setup') setCreated(await setUpSync({ token, passphrase: pass, deviceName: name.trim() || guessDeviceName(), role }));
      else await joinSync({ token, syncId, passphrase: pass, deviceName: name.trim() || guessDeviceName(), role });
      setPass('');
      setPass2('');
      setToken('');
      setMode('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyId() {
    if (!config) return;
    try {
      await navigator.clipboard.writeText(config.gistId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — the ID is shown to copy by hand */
    }
  }

  const intro = (
    <p className="text-sm text-gray-500">
      See the same GTD Ivy Lee list, habits and Ongoing trackers on your iPad and iPhone. Ticks, new priorities, habit check-ins and progress
      on either device update the other — including the Next Actions, Ongoing progress and habit streaks behind them.
    </p>
  );

  const security = (
    <div className="flex gap-2 p-3 rounded-xl bg-gray-50 text-[11px] text-gray-500 leading-relaxed">
      <Lock size={14} className="text-gray-400 shrink-0 mt-0.5" />
      <p>
        End-to-end encrypted: your list is locked on this device with AES-256 using a key made from your passphrase, then
        stored as unreadable ciphertext in a <b>secret gist</b> on your own GitHub account. GitHub can't read it, and the
        passphrase never leaves your devices. Only your Ivy Lee list, habits and Ongoing trackers are shared — nothing else.
      </p>
    </div>
  );

  if (config) {
    return (
      <div className="space-y-4">
        {created && (
          <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">
            <p className="font-semibold">Sync is on for this device.</p>
            <p className="text-xs mt-1">
              On your other device, open Settings → Sync → <b>Join from another device</b> and enter the Sync ID below, a
              GitHub token and the same passphrase.
            </p>
          </div>
        )}
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${lastError ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
            {syncing ? <RefreshCw size={18} className="animate-spin" /> : lastError ? <CloudOff size={18} /> : <Cloud size={18} />}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900">{lastError ? 'Sync needs attention' : 'Sync is on'}</p>
            <p className="text-xs text-gray-500">
              Last synced {ago(lastSyncAt)}
              {lastRemote && ` · last change from ${lastRemote.by} ${ago(lastRemote.at)}`}
            </p>
          </div>
          <button className="btn-secondary py-1.5 px-3 text-xs" onClick={() => void syncNow()} disabled={syncing}>
            <RefreshCw size={13} /> Sync now
          </button>
        </div>
        {lastError && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{lastError}</p>}

        <div>
          <p className="text-xs font-semibold text-gray-700 mb-1">Sync ID — enter this on your other device</p>
          <div className="flex gap-2">
            <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-gray-100 text-xs text-gray-700" data-testid="sync-id">
              {config.gistId}
            </code>
            <button className="btn-secondary py-1.5 px-3 text-xs" onClick={copyId}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="sync-name">
            This device is called
          </label>
          <input id="sync-name" className="input" value={config.deviceName} onChange={(e) => setDeviceName(e.target.value)} />
        </div>
        <RolePicker role={config.role} onChange={setRole} />
        {security}

        {confirmOff ? (
          <div className="flex items-center gap-2">
            <p className="text-xs text-gray-600 flex-1">Stop syncing this device? Its data stays here; the other device keeps working.</p>
            <button className="btn-secondary py-1.5 px-3 text-xs" onClick={() => setConfirmOff(false)}>
              Keep
            </button>
            <button
              className="btn-danger py-1.5 px-3 text-xs"
              onClick={() => {
                disconnectSync();
                setConfirmOff(false);
                setCreated('');
              }}
            >
              Turn off
            </button>
          </div>
        ) : (
          <button className="text-xs text-red-500" onClick={() => setConfirmOff(true)}>
            Turn off sync on this device
          </button>
        )}
      </div>
    );
  }

  if (mode === 'idle') {
    return (
      <div className="space-y-4">
        {intro}
        <div className="grid sm:grid-cols-2 gap-2">
          <button className="btn-primary justify-center py-3" onClick={() => start('setup')}>
            Set up on this device first
          </button>
          <button className="btn-secondary justify-center py-3" onClick={() => start('join')}>
            Join from another device
          </button>
        </div>
        <p className="text-xs text-gray-400">Start on the device that has all your data (your iPad), then join from your iPhone.</p>
        {security}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {intro}
      <ol className="text-xs text-gray-600 space-y-1 list-decimal pl-4">
        <li>
          <a href={TOKEN_URL} target="_blank" rel="noreferrer" className="text-blue-600 font-semibold inline-flex items-center gap-0.5">
            Create a GitHub token <ExternalLink size={11} />
          </a>{' '}
          — the link pre-selects only the <b>gist</b> permission, so it can't touch your code. Pick an expiry, generate, and
          copy it.
        </li>
        <li>{mode === 'setup' ? 'Choose a passphrase you’ll also type on your other device.' : 'Enter the Sync ID and passphrase from your first device.'}</li>
      </ol>

      <div>
        <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="sync-token">
          GitHub token
        </label>
        <input
          id="sync-token"
          className="input font-mono"
          type="password"
          autoComplete="off"
          placeholder="ghp_…"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          required
        />
      </div>
      {mode === 'join' && (
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="sync-id">
            Sync ID
          </label>
          <input id="sync-id" className="input font-mono" autoComplete="off" value={syncId} onChange={(e) => setSyncId(e.target.value)} required />
        </div>
      )}
      <div>
        <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="sync-pass">
          Passphrase
        </label>
        <input
          id="sync-pass"
          className="input"
          type="password"
          autoComplete="new-password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          required
        />
        {mode === 'setup' && (
          <input
            className="input mt-2"
            type="password"
            autoComplete="new-password"
            placeholder="Type it again"
            aria-label="Confirm passphrase"
            value={pass2}
            onChange={(e) => setPass2(e.target.value)}
            required
          />
        )}
        <p className="text-[11px] text-gray-400 mt-1">
          It can't be recovered — if you forget it, set sync up again. Use a few random words, not a password you use elsewhere.
        </p>
      </div>
      <div>
        <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="sync-device">
          This device is called
        </label>
        <input id="sync-device" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <RolePicker role={role} onChange={setRoleDraft} />

      {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      <div className="flex gap-2">
        <button type="button" className="btn-secondary" onClick={() => setMode('idle')} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn-primary flex-1 justify-center" disabled={busy}>
          {busy ? <RefreshCw size={15} className="animate-spin" /> : <Lock size={15} />}
          {mode === 'setup' ? 'Encrypt & turn on sync' : 'Join & sync'}
        </button>
      </div>
      {security}
    </form>
  );
}
