// Pitch page: field-test results as charts (from the site, or from this phone's field test).
import { loadTrials, renderResults } from './results.js';
import { mountPlay } from './play.js';

mountPlay(document.getElementById('pitchPlay'));
import('./phone3d.js').then(m => m.reveal(document.querySelector('main'))).catch(() => {});
// Measured accuracy: the last full run of the accuracy lab (media/eval/results.json)
(async () => {
  const box = document.getElementById('measured');
  if (!box) return;
  try {
    const r = await (await fetch('media/eval/results.json', { cache: 'no-cache' })).json();
    const c = r.captions, s = r.sounds;
    const h = (t, cls, x) => { const e = document.createElement(t); if (cls) e.className = cls; if (x !== undefined) e.textContent = x; return e; };
    box.textContent = '';
    const tiles = h('div', 'tiles');
    const tile = (b, t) => { const d = h('div', 'tile'); d.append(h('b', null, b), h('span', null, t)); tiles.appendChild(d); };
    tile(`${c.accuracy}%`, `words right, private captions on the device (${c.n} recordings)`);
    tile(`${(c.delayMs / 1000).toFixed(1)} s`, 'median time to write a sentence after it ends');
    tile(`${c.gap ? c.gap.points : 0} pts`, 'gap between the best and the worst voice');
    box.appendChild(tiles);
    const chart = (title, groups) => {
      const f = h('figure', 'acc-chart'); f.appendChild(h('figcaption', null, title));
      for (const g of groups) { const row = h('div', 'acc-bar'); const tr = h('span', 'acc-bar-track'); const fill = h('span', 'acc-bar-fill'); fill.style.width = g.accuracy + '%'; tr.appendChild(fill); row.append(h('span', 'acc-bar-label', g.label), tr, h('span', 'acc-bar-value', g.accuracy + '%')); f.appendChild(row); }
      return f;
    };
    const two = h('div', 'measured-two');
    two.append(chart('Words right, by room', c.byCond), chart('Words right, by voice', c.byVoice));
    box.appendChild(two);
    if (r.compare) box.appendChild(h('p', 'acc-gap', `Improved: the bigger Whisper model, run on the graphics card, gets ${c.accuracy}% of words right (was ${r.compare.accuracy}% with the small one), ${c.byCond[c.byCond.length - 1].accuracy}% with other people talking (was ${r.compare.byCond[r.compare.byCond.length - 1].accuracy}%), and writes a sentence in ${(c.delayMs / 1000).toFixed(1)} s (was ${(r.compare.delayMs / 1000).toFixed(1)} s).`));
    if (c.gap) box.appendChild(h('p', 'acc-gap', c.gap.points <= 3 ? `Fairness: all five voices score within ${c.gap.points} points of each other.` : `Fairness: a ${c.gap.points}-point gap between ${c.gap.best.label} and ${c.gap.worst.label}. We report it instead of hiding it, and test real voices next.`));
    if (s) box.appendChild(h('p', 'muted', `Sound alerts on made-up test sounds (a beep pattern, a synthesized doorbell and siren): ${s.caught} of ${s.positives} caught${r.soundsBuiltIn ? ` (the built-in rules alone: ${r.soundsBuiltIn.caught})` : ''}, ${s.falseAlerts} false alert${s.falseAlerts === 1 ? '' : 's'} in ${s.negatives} tests of talking, music and fan noise. The app's sound training was made without recording anyone, from thousands of generated sounds and voices, and never heard these test sounds. The real measure is still the field test with real alarms and doorbells.`));
    box.appendChild(h('p', 'muted', `Run on ${new Date(r.at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })} in ${r.device}. Test voices are computer voices; the test sounds are made by the page. Real people and real rooms: see the field test above.`));
  } catch { box.textContent = ''; box.appendChild(document.createTextNode('Open the accuracy lab to run the tests.')); }
})();
import('./motion.js').then(m => m.mountPitch(document.querySelector('main'))).catch(() => {});

const el = document.getElementById('results'), src = document.getElementById('resultsSource');
const { trials, source, at } = await loadTrials();
if (trials.length) {
  renderResults(el, trials);
  src.textContent = source === 'site'
    ? `Field test results, updated ${new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}.`
    : 'Field test results saved on this phone (not sent to the site yet).';
} else {
  src.textContent = '';
  el.innerHTML = '<p class="placeholder">Field testing with deaf and hard-of-hearing people comes next. Results will appear here as charts: words captioned right in each kind of room, sounds caught, false alerts, and what testers said.</p>';
}
window.__pitch = { trials, source };
