// Pitch page: field-test results as charts (from the site, or from this phone's field test).
import { loadTrials, renderResults } from './results.js';
import { mountPlay } from './play.js';

mountPlay(document.getElementById('pitchPlay'));
import('./phone3d.js').then(m => m.reveal(document.querySelector('main'))).catch(() => {});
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
  el.innerHTML = '<p class="placeholder">Field testing with deaf and hard-of-hearing people is under way. Results appear here as charts: words captioned right in each kind of room, sounds caught, false alerts, and what testers said.</p>';
}
window.__pitch = { trials, source };
