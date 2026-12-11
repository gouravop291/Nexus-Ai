// Executes the IIFE-bundled app inside jsdom and reports whether #root mounts.
const fs = require('fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const bundlePath = path.resolve(__dirname, 'out/bundle.iife.js');
const html = `<!doctype html><html><body><div id="root"></div></body></html>`;

const dom = new JSDOM(html, {
  url: 'http://localhost/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// --- Browser API polyfills that the app touches at load/first-render ---
window.matchMedia = window.matchMedia || function (q) {
  return {
    matches: false,
    media: q,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false; },
  };
};

// IndexedDB: provide a minimal no-op stub so idb/openDB doesn't throw at import.
class NoopReq { constructor(){ this.result=null; this.error=null; } }
function storeStub(name){
  return {
    name,
    getAll: async () => [],
    get: async () => undefined,
    add: async () => {},
    put: async () => {},
    delete: async () => {},
    clear: async () => {},
    createObjectStore(){ return { createIndex(){} }; },
  };
}
const dbStub = {
  objectStoreNames: { contains: () => true, includes: () => true, toString(){return 'x';} },
  objectStore: (n) => storeStub(n),
  transaction: () => ({
    objectStore: (n) => storeStub(n),
    done: Promise.resolve(),
  }),
  createObjectStore: (n) => storeStub(n),
  version: 1,
};
window.indexedDB = window.indexedDB || {
  open: () => new Promise((res) => res(dbStub)),
  deleteDatabase: () => {},
};

// WebAuthn / media: undefined on purpose — app guards with typeof window checks.
// Provide requestAnimationFrame.
let rafId = 0;
window.requestAnimationFrame = (cb) => { rafId++; return rafId; };
window.cancelAnimationFrame = (id) => {};

// ResizeObserver stub (some libs may use it)
window.ResizeObserver = window.ResizeObserver || class { observe(){} unobserve(){} disconnect(){} };
window.IntersectionObserver = window.IntersectionObserver || class { observe(){} unobserve(){} disconnect(){} };

// Capture console
let errors = [];
let smokes = [];
const origLog = console.log;
console.log = (...a) => {
  const line = a.join(' ');
  if (line.startsWith('SMOKE_')) smokes.push(line);
  origLog(line);
};
const origErr = console.error;
console.error = (...a) => {
  errors.push(a.map(String).join(' '));
};

window.addEventListener('error', (e) => errors.push('WINERR: ' + e.message));
process.on('unhandledRejection', (e) => errors.push('UNHANDLED_REJECT: ' + (e && e.stack ? e.stack : String(e))));

// Expose globals the IIFE expects on global scope
global.window = window;
global.document = window.document;
global.navigator = window.navigator;
global.localStorage = window.localStorage;
global.location = window.location;
global.requestAnimationFrame = window.requestAnimationFrame;
global.cancelAnimationFrame = window.cancelAnimationFrame;
global.indexedDB = window.indexedDB;

function main() {
  try {
    const code = fs.readFileSync(bundlePath, 'utf8');
    // Run in a context where `window`/`document` are global
    const fn = new Function('window','document','navigator','localStorage','indexedDB','requestAnimationFrame','cancelAnimationFrame','ResizeObserver','IntersectionObserver', 'process','console', code);
    fn(window, window.document, window.navigator, window.localStorage, window.indexedDB,
       window.requestAnimationFrame, window.cancelAnimationFrame,
       window.ResizeObserver, window.IntersectionObserver, process, console);
    origLog('SMOKE: bundle executed without synchronous throw');
    setTimeout(() => {
      origLog('=== SMOKE REPORT ===');
      smokes.forEach(s => origLog(s));
      const rootLen = window.document.getElementById('root').innerHTML.length;
      origLog('ROOT_HTML_LEN=' + rootLen);
      if (errors.length) {
        origLog('--- ERRORS (' + errors.length + ') ---');
        errors.slice(0, 20).forEach((e, i) => origLog(i + ': ' + e));
      } else {
        origLog('NO CAPTURED ERRORS');
      }
      process.exit(rootLen === 0 ? 2 : 0);
    }, 5000);
  } catch (e) {
    origLog('SMOKE: SYNCHRONOUS THROW during bundle eval');
    origLog(e && e.stack ? e.stack : String(e));
    if (errors.length) { errors.slice(0,20).forEach((e,i)=>origLog(i+': '+e)); }
    process.exit(3);
  }
}

main();
