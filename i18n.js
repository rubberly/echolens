// The app's own screens in Spanish. Text comes from i18n-es.js (keys are the English text);
// the captions themselves are never touched: they show what people really said.
import { ES, ES_PATTERNS } from './i18n-es.js';

const SKIP = '#lines, #interim, #f2fLines, #f2fInterim, .captions .line, .p3-lines, .pl-out, .pl-lines, [data-no-i18n], script, style, svg, #langSelect, #uiLangSelect';
const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
const patterns = ES_PATTERNS.map(([en, es]) => {
  const rx = new RegExp('^' + en.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\d)\}/g, '(.+?)') + '$');
  return { rx, order: [...en.matchAll(/\{(\d)\}/g)].map(m => Number(m[1])), es };
});

// One string: exact match first, then the patterns with numbers or names in them.
export function es(text) {
  const key = String(text).replace(/\s+/g, ' ').trim();
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(ES, key)) return ES[key];
  for (const p of patterns) {
    const m = p.rx.exec(key);
    if (!m) continue;
    let out = p.es;
    p.order.forEach((n, i) => { const v = m[i + 1]; out = out.replace(`{${n}}`, (ES[v] !== undefined ? ES[v] : v)); });
    return out;
  }
  return null;
}

function skipped(node) {
  const e = node.nodeType === 1 ? node : node.parentElement;
  return !e || !!e.closest(SKIP);
}
// a headline split into animated words is translated as one sentence
function whole(e) {
  const t = es(e.textContent);
  if (t !== null && t !== e.textContent.trim()) e.textContent = t;
}
function textNode(n) {
  if (skipped(n)) return;
  const w = n.parentElement && n.parentElement.closest('[data-i18n-whole]');
  if (w) return whole(w);
  const v = n.nodeValue;
  const t = es(v);
  if (t === null || t === v.trim()) return;
  const lead = /^\s*/.exec(v)[0], trail = /\s*$/.exec(v)[0];
  n.nodeValue = lead + t + trail;
}
function element(e) {
  if (skipped(e)) return;
  for (const a of ATTRS) {
    const v = e.getAttribute(a);
    if (v) { const t = es(v); if (t !== null && t !== v) e.setAttribute(a, t); }
  }
}
function walk(root) {
  if (root.nodeType === 3) return textNode(root);
  if (root.nodeType !== 1 || skipped(root)) return;
  element(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n => (n.nodeType === 1 && n.matches(SKIP)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  // collect first: translating can replace nodes, which would stop a live walk
  const nodes = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) nodes.push(n);
  for (const n of nodes) if (n.isConnected) n.nodeType === 3 ? textNode(n) : element(n);
}

let observer = null;
export function startSpanish(root = document.body) {
  document.documentElement.lang = 'es';
  if (document.title) document.title = es(document.title) || document.title;
  walk(root);
  observer = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') textNode(m.target);
      else if (m.type === 'attributes') element(m.target);
      else m.addedNodes.forEach(walk);
    }
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
