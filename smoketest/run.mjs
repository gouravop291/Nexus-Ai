// Executes the real production ES module bundle inside jsdom + fake-indexeddb
// (faithful phone scenario where IndexedDB IS available) and reports whether
// #root mounts, plus any sync / async errors.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
// Auto-build: populates globalThis with a working IndexedDB (indexedDB,
// IDBKeyRange, IDBRequest, IDBTransaction, etc.)
import 'fake-indexeddb/auto';

const here = path.dirname(fileURLToPath(import.meta.url));
const bundlePath = path.resolve(here, 'out/bundle.iife.js');
const html = '<!doctype html><html><body><div id="root"></div></body></html>';

const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
const { window } = dom;

// ---- Browser API polyfills jsdom lacks ----
window.matchMedia = window.matchMedia || ((q) => ({
  matches: false, media: q, onchange: null,
  addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  dispatchEvent() { return false; },
}));
let rafId = 0;
window.requestAnimationFrame = (cb) => { rafId++; setTimeout(() => cb(performance.now()), 16); return rafId; };
window.cancelAnimationFrame = () => {};
window.ResizeObserver = window.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
window.IntersectionObserver = window.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
// React's scheduler needs these to flush work; jsdom lacks MessageChannel.
if (!window.MessageChannel) window.MessageChannel = (globalThis.MessageChannel);
if (!window.setImmediate) window.setImmediate = (globalThis.setImmediate);
if (!window.clearImmediate) window.clearImmediate = (globalThis.clearImmediate);

// ---- Error capture ----
const captured = [];
window.addEventListener('error', (e) => captured.push('WINERR: ' + e.message));
process.on('unhandledRejection', (e) => captured.push('UNHANDLED: ' + (e && e.stack ? e.stack : String(e))));

const origLog = console.log;
const origErr = console.error;
const smokes = [];
console.log = (...a) => { const l = a.join(' '); if (l.startsWith('SMOKE_')) smokes.push(l); origLog(l); };
console.error = (...a) => { captured.push('ERR: ' + a.map(String).join(' ')); };

// ---- Expose DOM + IndexedDB globals on globalThis so the ESM bundle reads them ----
const DOM_GLOBALS = [
  'document', 'navigator', 'location', 'localStorage', 'sessionStorage',
  'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'IntersectionObserver',
  'getComputedStyle', 'matchMedia',
  'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement',
  'HTMLButtonElement', 'HTMLAnchorElement', 'HTMLImageElement', 'HTMLCanvasElement',
  'HTMLIFrameElement', 'Element', 'Node', 'SVGElement', 'Text', 'Comment', 'DocumentFragment',
  'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'InputEvent',
  'UIEvent', 'TouchEvent', 'PointerEvent', 'WheelEvent', 'EventTarget', 'MutationObserver',
  'DOMParser', 'XMLSerializer', 'Blob', 'File', 'FileReader', 'URL', 'URLSearchParams',
  'atob', 'btoa', 'performance', 'Image', 'AbortController', 'AbortSignal', 'History',
  'CSSStyleSheet', 'CSSStyleRule', 'MediaQueryList', 'DOMRect', 'DOMRectReadOnly',
  'Range', 'NodeList', 'HTMLCollection', 'Storage', 'Worker', 'MessageChannel',
  'setImmediate', 'clearImmediate',
  'indexedDB', 'IDBKeyRange', 'IDBRequest', 'IDBTransaction',
  'IDBCursor', 'IDBCursorWithValue', 'IDBDatabase', 'IDBObjectStore', 'IDBIndex', 'IDBOpenCursorRequest',
  'IDBVersionChangeEvent',
];
for (const k of DOM_GLOBALS) {
  try { if (window[k] !== undefined && globalThis[k] === undefined) globalThis[k] = window[k]; } catch {}
}
// self must point at the window (some libraries check self)
try { Object.defineProperty(globalThis, 'self', { value: window, configurable: true }); } catch {}
globalThis.window = window;

function finish(code, extra) {
  const rootLen = window.document.getElementById('root').innerHTML.length;
  origLog('=== SMOKE REPORT ===');
  smokes.forEach((s) => origLog(s));
  origLog('ROOT_HTML_LEN=' + rootLen);
  if (extra) extra.forEach((e) => origLog('  ' + e));
  if (captured.length) {
    origLog('--- ERRORS (' + captured.length + ') ---');
    captured.slice(0, 25).forEach((e) => origLog(e));
  } else {
    origLog('NO CAPTURED ERRORS');
  }
  process.exit(code);
}

try {
  await import('file://' + bundlePath).then(() => {
    origLog('SMOKE: bundle imported OK');
    setTimeout(() => finish(0), 5000);
  }).catch((e) => {
    origLog('SMOKE: async import threw');
    finish(3, [e && e.stack ? e.stack : String(e)]);
  });
} catch (e) {
  origLog('SMOKE: sync import threw');
  process.exit(3);
}
