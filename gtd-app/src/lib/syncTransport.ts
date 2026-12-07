/**
 * End-to-end encrypted storage for device sync.
 *
 * The shared state is encrypted on the device with AES-256-GCM, using a key
 * derived from a passphrase (PBKDF2-SHA256, 310k iterations). Only the
 * ciphertext is uploaded — to a secret GitHub Gist the user owns — so GitHub
 * never sees the content, and the passphrase never leaves the device.
 */

export const SYNC_FILE = 'lets-get-things-done.sync.json';
const APP_TAG = 'lets-get-things-done-sync';
const ITERATIONS = 310_000;
const API = 'https://api.github.com';

interface Envelope {
  app: string;
  v: 1;
  kdf: { name: 'PBKDF2-SHA256'; iterations: number; salt: string };
  iv: string;
  ct: string;
}

export type SyncErrorKind = 'auth' | 'not-found' | 'network' | 'passphrase' | 'format' | 'other';

export class SyncError extends Error {
  kind: SyncErrorKind;
  constructor(message: string, kind: SyncErrorKind = 'other') {
    super(message);
    this.kind = kind;
  }
}

// ─── Crypto ──────────────────────────────────────────────────────────────────

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64e(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

function b64d(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function newSalt(): string {
  return b64e(crypto.getRandomValues(new Uint8Array(16)));
}

/** Derive the 256-bit content key from the passphrase. Returned as base64 so it can be kept on this device. */
export async function deriveKey(passphrase: string, salt: string, iterations = ITERATIONS): Promise<string> {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(salt), iterations }, base, 256);
  return b64e(bits);
}

async function aesKey(keyB64: string) {
  return crypto.subtle.importKey('raw', b64d(keyB64), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(keyB64: string, salt: string, data: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(keyB64), enc.encode(JSON.stringify(data)));
  const envelope: Envelope = { app: APP_TAG, v: 1, kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, salt }, iv: b64e(iv), ct: b64e(ct) };
  return JSON.stringify(envelope);
}

export function readEnvelope(text: string): Envelope {
  try {
    const e = JSON.parse(text) as Envelope;
    if (e.app !== APP_TAG || !e.iv || !e.ct || !e.kdf?.salt) throw new Error();
    return e;
  } catch {
    throw new SyncError('That Sync ID points at something that isn’t a Let’s Get Things Done sync file.', 'format');
  }
}

export async function open<T>(keyB64: string, text: string): Promise<T> {
  const e = readEnvelope(text);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(e.iv) }, await aesKey(keyB64), b64d(e.ct));
    return JSON.parse(dec.decode(plain)) as T;
  } catch {
    throw new SyncError('Couldn’t decrypt — the passphrase doesn’t match the one used on your other device.', 'passphrase');
  }
}

// ─── GitHub Gist transport ───────────────────────────────────────────────────

async function gh(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new SyncError('Offline or GitHub is unreachable — will retry.', 'network');
  }
  if (res.status === 401) throw new SyncError('GitHub rejected the token. It may have expired — paste a new one.', 'auth');
  if (res.status === 403) throw new SyncError('GitHub refused the request — check the token has the “gist” permission.', 'auth');
  if (res.status === 404) throw new SyncError('Sync file not found. Check the Sync ID, and that the token belongs to the same GitHub account.', 'not-found');
  if (!res.ok) throw new SyncError(`GitHub error ${res.status} — will retry.`, 'network');
  return res;
}

export async function createRemote(token: string, content: string): Promise<string> {
  const res = await gh(token, '/gists', {
    method: 'POST',
    body: JSON.stringify({
      description: "Let's Get Things Done — encrypted device sync (unreadable without your passphrase)",
      public: false,
      files: { [SYNC_FILE]: { content } },
    }),
  });
  return ((await res.json()) as { id: string }).id;
}

export async function readRemote(token: string, gistId: string): Promise<string | null> {
  const res = await gh(token, `/gists/${encodeURIComponent(gistId)}`);
  const body = (await res.json()) as { files: Record<string, { content?: string; truncated?: boolean; raw_url?: string }> };
  const file = body.files?.[SYNC_FILE];
  if (!file) return null;
  if (file.truncated && file.raw_url) {
    try {
      return await (await fetch(file.raw_url, { cache: 'no-store' })).text();
    } catch {
      throw new SyncError('Offline or GitHub is unreachable — will retry.', 'network');
    }
  }
  return file.content ?? null;
}

export async function writeRemote(token: string, gistId: string, content: string): Promise<void> {
  await gh(token, `/gists/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ files: { [SYNC_FILE]: { content } } }),
  });
}
