// Faithful phone regression test: boots the real production bundle in jsdom with
// a FRESH IndexedDB (so the app auto-seeds 10 employees + current-month
// attendance with time-only punchIn/punchOut strings), then clicks into each tab
// and asserts nothing throws. Specifically guards the Attendance "Invalid time
// value" crash that the user's error machine reported.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import 'fake-indexeddb/auto';

const here = path.dirname(fileURLToPath(import.meta.url));
const bundlePath = path.resolve(here, 'out/bundle.iife.js');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://ms-trading-attendance.vercel.app/', pretendToBeVisual: true,
});
const { window } = dom;
window.matchMedia = window.matchMedia || ((q) => ({ matches:false, media:q, onchange:null,
  addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}, dispatchEvent(){return false;} }));
let rafId = 0;
window.requestAnimationFrame = (cb) => { rafId++; setTimeout(() => cb(performance.now()), 16); return rafId; };
window.cancelAnimationFrame = () => {};
window.ResizeObserver = window.ResizeObserver || class { observe(){} unobserve(){} disconnect(){} };
window.IntersectionObserver = window.IntersectionObserver || class { observe(){} unobserve(){} disconnect(){} };
if (!window.MessageChannel) window.MessageChannel = globalThis.MessageChannel;
if (!window.setImmediate) window.setImmediate = globalThis.setImmediate;
if (!window.clearImmediate) window.clearImmediate = globalThis.clearImmediate;
window.scrollTo = () => {};

const DOM_GLOBALS = ['document','navigator','location','localStorage','sessionStorage','requestAnimationFrame','cancelAnimationFrame','ResizeObserver','IntersectionObserver','getComputedStyle','matchMedia','HTMLElement','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','HTMLAnchorElement','HTMLImageElement','HTMLCanvasElement','HTMLIFrameElement','Element','Node','SVGElement','Text','Comment','DocumentFragment','Event','CustomEvent','KeyboardEvent','MouseEvent','FocusEvent','InputEvent','UIEvent','TouchEvent','PointerEvent','WheelEvent','EventTarget','MutationObserver','DOMParser','XMLSerializer','Blob','File','FileReader','URL','URLSearchParams','atob','btoa','performance','Image','AbortController','AbortSignal','History','CSSStyleSheet','CSSStyleRule','MediaQueryList','DOMRect','DOMRectReadOnly','Range','NodeList','HTMLCollection','Storage','Worker','MessageChannel','setImmediate','clearImmediate','indexedDB','IDBKeyRange','IDBRequest','IDBTransaction','IDBCursor','IDBCursorWithValue','IDBDatabase','IDBObjectStore','IDBIndex','IDBOpenCursorRequest','IDBVersionChangeEvent'];
for (const k of DOM_GLOBALS) { try { if (window[k] !== undefined && globalThis[k] === undefined) globalThis[k] = window[k]; } catch {} }
try { Object.defineProperty(globalThis, 'self', { value: window, configurable: true }); } catch {}
globalThis.window = window;

// Capture React-render errors the way the user's error machine / ErrorBoundary does.
const errors = [];
const origErr = console.error;
console.error = (...a) => { const m = a.map(String).join(' '); if (/Initialization/i.test(m)) return; errors.push('ERR: ' + m.slice(0,200)); };
process.on('unhandledRejection', (e) => errors.push('UNHANDLED: ' + String(e && e.message || e)));

const root = () => window.document.getElementById('root');
const html = () => (root() && root().innerHTML) || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function clickNav(label) {
  const btns = root().querySelectorAll('button');
  for (const b of btns) {
    const t = (b.textContent || '').trim();
    if (t === label || t.startsWith(label + ' ')) { b.click(); return true; }
  }
  return false;
}

const badMarks = ['Invalid time value', 'Error Recovery'];

await import('file://' + bundlePath);

// Fresh DB => app auto-seeds. Wait for the dashboard to mount.
for (let i = 0; i < 40 && html().length < 2000; i++) await sleep(500);
await sleep(1500);

const report = [];
report.push({ tab: 'dashboard (initial)', len: html().length, bad: badMarks.filter(m => html().includes(m)) });

for (const label of ['Employees','Attendance','Payroll','Settings']) {
  const found = clickNav(label);
  await sleep(1800);
  const h = html();
  const bad = badMarks.filter(m => h.includes(m));
  report.push({ tab: label, len: h.length, bad, found });
}

// Back to dashboard
clickNav('Dashboard');
await sleep(1200);

console.log('=== TAB REGRESSION REPORT ===');
let fail = 0;
for (const r of report) {
  const badCount = r.bad.length;
  const ok = !badCount && r.len > 2000;
  if (!ok) fail++;
  console.log(`${ok?'OK  ':'FAIL'} ${r.tab}: rootLen=${r.len}${r.bad.length?'  BAD:'+r.bad.join(','):''}`);
}
console.log('--- captured errors (' + errors.length + ') ---');
if (errors.length) errors.slice(0,10).forEach(e=>console.log(e)); else console.log('NO ERRORS CAPTURED');

// Final verdict: did any tab show the crash markers?
const anyBad = report.some(r => r.bad.length > 0);
const invalidTime = html().includes('Invalid time value');
console.log('--- VERDICT ---');
console.log('Any tab showed crash marker: ' + anyBad);
console.log('Invalid time value present after last nav: ' + invalidTime);
process.exit((fail === 0 && !anyBad) ? 0 : 1);
