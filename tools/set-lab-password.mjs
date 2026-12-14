// Sets the training lab's password without a GitHub key: writes lab-lock.json (a salted hash, not the password).
// Usage (the password is read from the keyboard, so it isn't saved in your shell history):
//   node tools/set-lab-password.mjs
// Then publish lab-lock.json with the site.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { makeLock } from '../lablock.js';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const lines = [];
if (process.stdin.isTTY) process.stdout.write('New lab password (8 characters or more): ');
for await (const line of rl) { lines.push(line); if (lines.length >= 1) break; }
const pw = (lines[0] || '').trim();
if (pw.length < 8) { console.error('The password needs at least 8 characters.'); process.exit(1); }
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lab-lock.json');
fs.writeFileSync(out, JSON.stringify(await makeLock(pw)) + '\n');
console.log('Wrote lab-lock.json. Publish it with the site.');
