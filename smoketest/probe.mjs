// Confirms WHICH app UI is mounted after the harness boots the bundle.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import 'fake-indexeddb/auto';

const here = path.dirname(fileURLToPath(import.meta.url));
const bundlePath = path.resolve(here, 'out/bundle.iife.js');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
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

const DOM_GLOBALS = ['document','navigator','location','localStorage','sessionStorage','requestAnimationFrame','cancelAnimationFrame','ResizeObserver','IntersectionObserver','getComputedStyle','matchMedia','HTMLElement','HTMLInputElement','HTMLSelectElement','HTMLTextAreaElement','HTMLButtonElement','HTMLAnchorElement','HTMLImageElement','HTMLCanvasElement','HTMLIFrameElement','Element','Node','SVGElement','Text','Comment','DocumentFragment','Event','CustomEvent','KeyboardEvent','MouseEvent','FocusEvent','InputEvent','UIEvent','TouchEvent','PointerEvent','WheelEvent','EventTarget','MutationObserver','DOMParser','XMLSerializer','Blob','File','FileReader','URL','URLSearchParams','atob','btoa','performance','Image','AbortController','AbortSignal','History','CSSStyleSheet','CSSStyleRule','MediaQueryList','DOMRect','DOMRectReadOnly','Range','NodeList','HTMLCollection','Storage','Worker','MessageChannel','setImmediate','clearImmediate','indexedDB','IDBKeyRange','IDBRequest','IDBTransaction','IDBCursor','IDBCursorWithValue','IDBDatabase','IDBObjectStore','IDBIndex','IDBOpenCursorRequest','IDBVersionChangeEvent'];
for (const k of DOM_GLOBALS) { try { if (window[k] !== undefined && globalThis[k] === undefined) globalThis[k] = window[k]; } catch {} }
try { Object.defineProperty(globalThis, 'self', { value: window, configurable: true }); } catch {}
globalThis.window = window;

await import('file://' + bundlePath);
setTimeout(() => {
  const html = window.document.getElementById('root').innerHTML;
  for (const s of ['Dashboard','Employees','Kiosk','MS TRADING','Loading','glass-morphism','nav','button']) {
    console.log('HAS_' + s + '=' + html.includes(s));
  }
  console.log('PROBE_LEN=' + html.length);
  process.exit(0);
}, 3000);
