// Class notes: the whole conversation and its recap as one page the student keeps, prints or shares.
// Made on the phone from the captions; nothing is sent anywhere.
import { recapText } from './core.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clock = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function notesFileName(at = Date.now()) {
  const d = new Date(at);
  const p = n => String(n).padStart(2, '0');
  return `Sightline notes ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}.html`;
}

// lines: transcript lines; r: recap(lines); who(line) → a name or null
export function classNotesHTML({ lines, r, who = l => l.from || null, title = 'Class notes', at = Date.now() }) {
  const talk = lines.filter(l => String(l.text || '').trim());
  const day = new Date(at).toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const span = talk.length ? `${clock(talk[0].at)} to ${clock(talk[talk.length - 1].at)}` : '';
  const item = l => `<li>${who(l) ? `<b>${esc(who(l))}:</b> ` : ''}${esc(l.text)}</li>`;
  const block = (head, xs, cls) => xs.length ? `<h2 class="${cls}">${esc(head)}</h2><ul>${xs.map(item).join('')}</ul>` : '';
  const lineRow = l => {
    if (l.tag) return `<p class="tag">[${esc(l.text)}] <time>${clock(l.at)}</time></p>`;
    const name = l.you ? 'Me' : who(l);
    return `<p><time>${clock(l.at)}</time>${name ? `<b>${esc(name)}</b>` : ''}${esc(l.text)}${l.trans ? `<i>${esc(l.trans)}</i>` : ''}</p>`;
  };
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}: ${esc(day)}</title>
<style>
body{font:17px/1.55 "Atkinson Hyperlegible",system-ui,sans-serif;max-width:760px;margin:0 auto;padding:28px 20px 60px;color:#16150f;background:#fff}
header{border-bottom:3px solid #16150f;padding-bottom:12px;margin-bottom:8px}
h1{font-size:30px;margin:0 0 4px}.meta{color:#55524a;margin:0}
h2{font-size:19px;margin:26px 0 6px;padding-top:10px;border-top:1px solid #ddd8cc}
h2.q{border-top-color:#c79a00}ul{padding-left:20px;margin:0}li{margin:4px 0}
.all p{margin:0;padding:7px 0;border-bottom:1px solid #eeeae0;display:grid;grid-template-columns:72px 1fr;column-gap:10px}
.all p b{grid-column:2;display:block;font-size:14px;text-transform:uppercase;letter-spacing:.04em;color:#55524a}
.all p i{grid-column:2;display:block;color:#55524a}.all time{grid-row:1/4;color:#8a867c;font-size:14px;padding-top:2px}
.all p.tag{color:#8a867c;display:block}.all p.tag time{margin-left:6px}
footer{margin-top:30px;color:#8a867c;font-size:14px}
@media print{body{padding:0}h2{break-after:avoid}}
</style></head><body>
<header><h1>${esc(title)}</h1><p class="meta">${esc(day)}${span ? ` · ${esc(span)}` : ''} · ${talk.filter(l => !l.tag).length} lines</p></header>
${r && r.count ? `<p>${r.people && r.people.length ? `Who talked: ${r.people.map(p => esc(p.name)).join(', ')}. ` : ''}${r.topics && r.topics.length ? `Talked about: ${r.topics.map(esc).join(', ')}.` : ''}</p>
${block('Questions asked', r.questions, 'q')}
${block('Dates, times and things to bring', r.plans, 'q')}
${block('Main points', r.points, '')}` : '<p>Nothing was said.</p>'}
<h2>Everything that was said</h2>
<div class="all">${talk.map(lineRow).join('\n')}</div>
<footer>Written by Sightline from live captions, on the phone. Captions can get words wrong: check anything important.</footer>
</body></html>`;
}

// Plain text, for copying into another notes app.
export function classNotesText({ lines, r, who = l => l.from || null, at = Date.now() }) {
  const day = new Date(at).toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const all = lines.filter(l => String(l.text || '').trim()).map(l => l.tag ? `[${l.text}]` : `${clock(l.at)} ${l.you ? 'Me: ' : who(l) ? who(l) + ': ' : ''}${l.text}`);
  return [`Class notes, ${day}`, '', recapText(r, l => who(l) || ''), '', 'Everything that was said:', ...all].join('\n');
}
