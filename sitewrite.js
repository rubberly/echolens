// Writes a file on the Sightline site (GitHub, rubberly/echolens, branch `pages`) with the lab's key.
// The key lives on the site as lab-key.json, locked with the lab password (AES-GCM, PBKDF2-SHA256);
// it is only opened here, in the browser, with that password. Same scheme as lab.js.
const GH = { api: 'https://api.github.com', repo: 'rubberly/echolens', branch: 'pages', key: 'lab-key.json' };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));

async function passKey(password, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// (for tests) lock a key the way the lab does
export async function lockToken(token, password, rounds = 600000) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await passKey(password, salt, rounds), new TextEncoder().encode(token));
  return { version: 1, kdf: 'PBKDF2-SHA256', rounds, salt: b64(salt), iv: b64(iv), data: b64(data) };
}
export async function openSiteKey(password) {
  const res = await fetch(GH.key, { cache: 'no-store' });
  if (!res.ok) throw new Error('The training lab hasn\'t been set up yet, so there is no key to send with. Set it up in the lab first.');
  const box = await res.json();
  try {
    const key = await passKey(password, unb64(box.salt), box.rounds);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data)));
  } catch { throw new Error('That isn\'t the lab password.'); }
}
function gh(method, path, body, token) {
  const url = `${GH.api}/repos/${GH.repo}/contents/${path}` + (method === 'GET' ? `?ref=${GH.branch}` : '');
  return fetch(url, {
    method, cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}
function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export async function putSiteFile(path, text, message, token) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const cur = await gh('GET', path, null, token);
    if (!cur.ok && cur.status !== 404) throw new Error(`GitHub answered with an error (${cur.status}).`);
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    const res = await gh('PUT', path, { message, content: toBase64(text), branch: GH.branch, ...(sha ? { sha } : {}) }, token);
    if (res.ok) return;
    if (res.status === 409 && attempt === 0) continue;
    throw new Error(res.status === 401 ? 'GitHub didn\'t accept the key. Set the lab up again with a new one.' : `GitHub answered with an error (${res.status}).`);
  }
}
