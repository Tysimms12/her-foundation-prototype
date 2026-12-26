/**
 * Vault: the encryption core for the journal, notes and handwriting (Web Crypto only, no libraries).
 *
 * One random 256-bit data key encrypts everything (AES-GCM). That data key is never stored in the clear. It is stored
 * twice, each time wrapped (encrypted) by a key derived with PBKDF2-SHA256 from either
 *   1. the passcode Ty chooses, or
 *   2. the recovery key Ty is shown once and stores safely.
 * Either one opens the vault. Forgetting the passcode is recoverable with the recovery key. Losing both is permanent
 * data loss for encrypted content, by Ty's decision. Nothing here talks to a server: the recovery key and passcode never leave the device.
 */

export const VAULT_VERSION = 1;
/** OWASP's 2023 guidance for PBKDF2-HMAC-SHA256. Tests lower it so they run fast. */
export const DEFAULT_ITERATIONS = 600_000;
export const MIN_PASSCODE_LENGTH = 8;
/** A numeric PIN may be shorter, because on each device it is also bound to a key that never leaves that device. */
export const MIN_PIN_DIGITS = 6;

export interface Wrapped { iv: string; ct: string }
/**
 * Stored in the open. Holds no secret that can open the vault without the passcode (and this device) or the recovery key.
 * byPasscode and passSalt belong to ONE device; sharedPart() strips them so only the recovery-wrapped part is ever synced.
 */
export interface VaultRecord {
  v: number;
  iterations: number;
  passSalt?: string;
  recoverySalt: string;
  byPasscode?: Wrapped;
  byRecovery: Wrapped;
}
/** What may leave the device (sync, backup): the data key wrapped by the recovery key only. */
export const sharedPart = (r: VaultRecord): VaultRecord => ({ v: r.v, iterations: r.iterations, recoverySalt: r.recoverySalt, byRecovery: r.byRecovery });

const enc = new TextEncoder();
const dec = new TextDecoder();

const toB64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const rand = (n: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));

// Recovery key: 160 random bits as base32 (no 0/O/1/I confusion), shown in groups of four.
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newRecoveryKey(): string {
  const bytes = rand(20);
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return out.match(/.{1,4}/g)!.join('-');
}
/** Accept what a person types: any case, spaces or dashes. Returns null if it cannot be a recovery key. */
export function normalizeRecoveryKey(input: string): string | null {
  const clean = input.toUpperCase().replace(/[\s-]/g, '');
  if (clean.length !== 32 || [...clean].some((c) => !B32.includes(c))) return null;
  return clean.match(/.{1,4}/g)!.join('-');
}
const isRun = (s: string) => '0123456789012345678909876543210987654321098'.includes(s);
export function passcodeProblem(passcode: string): string | null {
  if (/^\d+$/.test(passcode)) {
    if (passcode.length < MIN_PIN_DIGITS) return `Use at least ${MIN_PIN_DIGITS} digits.`;
    if (/^(\d)\1+$/.test(passcode)) return 'Use more than one repeated digit.';
    if (isRun(passcode)) return 'Avoid counting up or down, like 123456.';
    return null;
  }
  if (passcode.length < MIN_PASSCODE_LENGTH) return `Use at least ${MIN_PASSCODE_LENGTH} characters, or a ${MIN_PIN_DIGITS}-digit PIN.`;
  if (/^(.)\1+$/.test(passcode)) return 'Use more than one repeated character.';
  return null;
}

// ---- Device key ----------------------------------------------------------------------------------------------------
// A short PIN is weak if someone copies the stored vault and guesses offline. So the PIN is first mixed with a random key
// that is made on this device, kept non-extractable in this device's storage, and never synced or backed up. A copy of the
// vault without that key cannot be guessed against. The recovery key (160 random bits) does not need it.

/** Make this device's key. Store the returned CryptoKey object in IndexedDB; it cannot be exported. */
export const newDeviceKey = (): Promise<CryptoKey> => crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) as Promise<CryptoKey>;

async function passcodeSecret(passcode: string, deviceKey: CryptoKey | null): Promise<string> {
  if (!deviceKey) return passcode;
  return toB64(await crypto.subtle.sign('HMAC', deviceKey, enc.encode(passcode)));
}

async function derive(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrap(raw: Uint8Array<ArrayBuffer>, key: CryptoKey): Promise<Wrapped> {
  const iv = rand(12);
  return { iv: toB64(iv), ct: toB64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, raw)) };
}
async function unwrap(w: Wrapped, key: CryptoKey): Promise<Uint8Array<ArrayBuffer> | null> {
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(w.iv) }, key, fromB64(w.ct))); } catch { return null; }
}
const asDataKey = (raw: Uint8Array<ArrayBuffer>, extractable = false) => crypto.subtle.importKey('raw', raw, 'AES-GCM', extractable, ['encrypt', 'decrypt']);

export interface CreatedVault { record: VaultRecord; recoveryKey: string; key: CryptoKey }

/** Make a new vault. The recovery key is returned once for Ty to save; only its wrapped effect is stored. */
export async function createVault(passcode: string, deviceKey: CryptoKey | null = null, iterations = DEFAULT_ITERATIONS): Promise<CreatedVault> {
  const problem = passcodeProblem(passcode);
  if (problem) throw new Error(problem);
  const raw = rand(32);
  const passSalt = rand(16), recoverySalt = rand(16);
  const recoveryKey = newRecoveryKey();
  const [pk, rk] = await Promise.all([derive(await passcodeSecret(passcode, deviceKey), passSalt, iterations), derive(recoveryKey.replace(/-/g, ''), recoverySalt, iterations)]);
  const record: VaultRecord = { v: VAULT_VERSION, iterations, passSalt: toB64(passSalt), recoverySalt: toB64(recoverySalt), byPasscode: await wrap(raw, pk), byRecovery: await wrap(raw, rk) };
  return { record, recoveryKey, key: await asDataKey(raw) };
}

/** Returns the data key, or null when the passcode is wrong. */
export async function unlockWithPasscode(record: VaultRecord, passcode: string, deviceKey: CryptoKey | null = null): Promise<CryptoKey | null> {
  if (!record.byPasscode) return null;
  const raw = await unwrap(record.byPasscode, await derive(await passcodeSecret(passcode, deviceKey), fromB64(record.passSalt ?? ""), record.iterations));
  return raw ? asDataKey(raw) : null;
}
export async function unlockWithRecoveryKey(record: VaultRecord, recoveryKey: string): Promise<CryptoKey | null> {
  const norm = normalizeRecoveryKey(recoveryKey);
  if (!norm) return null;
  const raw = await unwrap(record.byRecovery, await derive(norm.replace(/-/g, ''), fromB64(record.recoverySalt), record.iterations));
  return raw ? asDataKey(raw) : null;
}

/** Set a new passcode using the recovery key (forgotten passcode) or the old passcode. The recovery key itself stays valid. */
export async function resetPasscode(record: VaultRecord, proof: { passcode: string } | { recoveryKey: string }, newPasscode: string, deviceKey: CryptoKey | null = null): Promise<VaultRecord | null> {
  const problem = passcodeProblem(newPasscode);
  if (problem) throw new Error(problem);
  let raw: Uint8Array<ArrayBuffer> | null;
  if ('passcode' in proof) raw = record.byPasscode ? await unwrap(record.byPasscode, await derive(await passcodeSecret(proof.passcode, deviceKey), fromB64(record.passSalt ?? ""), record.iterations)) : null;
  else {
    const norm = normalizeRecoveryKey(proof.recoveryKey);
    raw = norm ? await unwrap(record.byRecovery, await derive(norm.replace(/-/g, ''), fromB64(record.recoverySalt), record.iterations)) : null;
  }
  if (!raw) return null;
  const passSalt = rand(16);
  return { ...record, passSalt: toB64(passSalt), byPasscode: await wrap(raw, await derive(await passcodeSecret(newPasscode, deviceKey), passSalt, record.iterations)) };
}

// ---- Encrypting content with the data key -------------------------------------------------------------------------

export const SEALED_PREFIX = 'enc1.';
export const isSealed = (s: unknown): s is string => typeof s === 'string' && s.startsWith(SEALED_PREFIX);

/** Encrypt any JSON value into one opaque string. A fresh random IV is used every time. */
export async function seal(key: CryptoKey, value: unknown): Promise<string> {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value)));
  return `${SEALED_PREFIX}${toB64(iv)}.${toB64(ct)}`;
}
/** Returns the value, or undefined when the text was not sealed with this key or has been altered. */
export async function open<T = unknown>(key: CryptoKey, sealed: string): Promise<T | undefined> {
  if (!isSealed(sealed)) return undefined;
  const [iv, ct] = sealed.slice(SEALED_PREFIX.length).split('.');
  if (!iv || !ct) return undefined;
  try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, key, fromB64(ct)))) as T; } catch { return undefined; }
}

/** Set up this device for a vault that was made elsewhere: prove it with the recovery key, then choose this device's PIN. */
export async function enrollDevice(shared: VaultRecord, recoveryKey: string, newPasscode: string, deviceKey: CryptoKey | null): Promise<{ record: VaultRecord; key: CryptoKey } | null> {
  const record = await resetPasscode(sharedPart(shared), { recoveryKey }, newPasscode, deviceKey);
  if (!record) return null;
  const key = await unlockWithRecoveryKey(record, recoveryKey);
  return key ? { record, key } : null;
}
