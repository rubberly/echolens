// Field-test results as charts, for the pitch page and the printable report.
// Data: field-results.json on the site (sent from the field test page), or this phone's own field test.
import { summarizeField, SOUND_TYPES } from './core.js';

export async function loadTrials() {
  try {
    const res = await fetch('field-results.json', { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      if (Array.isArray(j.trials) && j.trials.length) return { trials: j.trials, source: 'site', at: j.at };
    }
  } catch { /* not published yet */ }
  try {
    const t = JSON.parse(localStorage.getItem('echolens.fieldtest'));
    if (Array.isArray(t) && t.length) return { trials: t, source: 'phone' };
  } catch { /* nothing saved */ }
  return { trials: [], source: 'none' };
}

const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
// One horizontal bar chart: a single series (no legend), value labels at the bar ends, a title tooltip per bar.
function bars(title, rows, unit = '%') {
  if (!rows.length) return '';
  const body = rows.map(r => `
    <div class="bar-row" title="${esc(r.label)}: ${r.value}${unit} (${esc(r.note)})">
      <span class="bar-label">${esc(r.label)}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${Math.max(1, Math.min(100, r.value))}%"></span></span>
      <span class="bar-value">${r.value}${unit}</span>
    </div>`).join('');
  return `<figure class="chart"><figcaption>${esc(title)}</figcaption>${body}</figure>`;
}

export function renderResults(el, trials) {
  const s = summarizeField(trials);
  const testers = new Set(trials.map(t => t.tester)).size;
  const tiles = [];
  if (s.caption.n) tiles.push([`${s.caption.accuracy}%`, `of words captioned right (${s.caption.n} sentences)`]);
  if (s.sound.n) tiles.push([`${s.sound.hitRate}%`, `of test sounds caught (${s.sound.n} trials)`]);
  if (s.sound.quietTrials) tiles.push([`${s.sound.falseAlerts}`, `false alerts in ${s.sound.quietTrials} quiet trials`]);
  if (s.feedback.n) tiles.push([`${s.feedback.rating}/5`, `usefulness, rated by ${s.feedback.n} tester${s.feedback.n === 1 ? '' : 's'}`]);
  tiles.push([`${testers}`, `tester${testers === 1 ? '' : 's'}`]);
  const capRows = Object.values(s.caption.byCond).map(c => ({ label: c.label, value: c.accuracy, note: `${c.n} sentences` }));
  const soundRows = Object.entries(s.sound.byTarget).map(([id, b]) => ({ label: SOUND_TYPES[id].title, value: b.hitRate, note: `${b.hits} of ${b.n}${b.medianSeconds != null ? `, about ${b.medianSeconds} s` : ''}` }));
  const table = [
    ...capRows.map(r => `<tr><td>Captions: ${esc(r.label)}</td><td>${r.value}%</td><td>${esc(r.note)}</td></tr>`),
    ...soundRows.map(r => `<tr><td>Alert: ${esc(r.label)}</td><td>${r.value}%</td><td>${esc(r.note)}</td></tr>`),
  ].join('');
  el.innerHTML = `
    <div class="tiles">${tiles.map(([n, l]) => `<div class="tile"><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join('')}</div>
    <div class="charts">
      ${bars('Words captioned right, by room', capRows)}
      ${bars('Test sounds caught, by sound', soundRows)}
    </div>
    ${table ? `<details class="data-table"><summary>Show the numbers as a table</summary><table><thead><tr><th>Test</th><th>Result</th><th>Trials</th></tr></thead><tbody>${table}</tbody></table></details>` : ''}
    ${s.feedback.comments.length ? `<div class="quotes">${s.feedback.comments.slice(-3).map(c => `<blockquote>“${esc(c)}”</blockquote>`).join('')}</div>` : ''}`;
  return s;
}
