// The training lab's password, with no GitHub key. The site keeps only lab-lock.json: a random salt and a
// PBKDF2-SHA256 hash (600,000 rounds) of the password, never the password itself. Checking a password
// means hashing it the same way and comparing. (If the lab was set up with a GitHub key instead,
// lab-key.json holds that key locked with the password, and the password opens it.)
const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function hashPassword(password, salt, rounds = 600000) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, base, 256));
}
// a new lock file for a password (tools/set-lab-password.mjs, and the tests)
export async function makeLock(password, rounds = 600000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { version: 1, kdf: 'PBKDF2-SHA256', rounds, salt: b64(salt), hash: b64(await hashPassword(password, salt, rounds)) };
}
export async function checkLock(lock, password) {
  if (!lock || !lock.salt || !lock.hash) return false;
  const h = await hashPassword(password, unb64(lock.salt), lock.rounds || 600000);
  const want = unb64(lock.hash);
  let diff = h.length ^ want.length;
  for (let i = 0; i < Math.min(h.length, want.length); i++) diff |= h[i] ^ want[i];
  return diff === 0;
}
export async function loadLock() {
  try {
    const res = await fetch(`lab-lock.json?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

// Remembered on this phone after the right password: only the lock's public hash is kept as a marker,
// never the password. A new password (a new lock) makes the phone ask again. "Lock" in the lab forgets it.
export const TRUST_KEY = 'echolens.lab.trusted';
export function isTrusted(lock) { try { return !!lock && localStorage.getItem(TRUST_KEY) === lock.hash; } catch { return false; } }
export function trust(lock) { try { if (lock) localStorage.setItem(TRUST_KEY, lock.hash); } catch { /* private mode */ } }
export function forget() { try { localStorage.removeItem(TRUST_KEY); } catch { /* nothing */ } }
