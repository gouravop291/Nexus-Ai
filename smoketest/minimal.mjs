// Minimal repro: does React 19 mount at all in this jsdom + polyfill harness?
import { JSDOM } from 'jsdom';
import { createRoot } from 'react-dom/client';
import React from 'react';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const { window } = dom;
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
if (!window.MessageChannel) window.MessageChannel = globalThis.MessageChannel;
if (!window.setImmediate) window.setImmediate = globalThis.setImmediate;
if (!window.clearImmediate) window.clearImmediate = globalThis.clearImmediate;

for (const k of ['document', 'navigator', 'location', 'localStorage', 'requestAnimationFrame',
  'cancelAnimationFrame', 'ResizeObserver', 'IntersectionObserver', 'getComputedStyle',
  'matchMedia', 'MessageChannel', 'setImmediate', 'clearImmediate']) {
  try { globalThis[k] = window[k] ?? globalThis[k]; } catch {}
}
globalThis.window = window;

const el = window.document.getElementById('root');
const root = createRoot(el);
root.render(React.createElement('div', null, 'HELLO-MINIMAL'));

setTimeout(() => {
  console.log('MINIMAL_LEN=' + el.innerHTML.length + ' content=' + el.innerHTML.slice(0, 80));
  process.exit(0);
}, 2000);
