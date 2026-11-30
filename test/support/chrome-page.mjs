// The rest of chrome.* the app page uses, on top of chrome.mjs: tabs, windows, scripting, runtime, storage events.
// A Google Photos tab is a second jsdom window at https://photos.google.com/. chrome.scripting.executeScript
// runs the app's own page function there, as Chrome runs it in the tab's MAIN world, with arguments and the
// result passed through structured clone. Its fetch is Node's real one, which MSW answers.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { installChrome, identity } from './chrome.mjs';

const MANIFEST = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../extension/manifest.json'), 'utf8'));
export const EXT_ID = 'bplbdmkohpldgicplabdeplehdcnfcfa';

/** One place that keeps listeners, as a chrome event does. */
const event = () => {
  const fns = new Set();
  return { addListener: (f) => fns.add(f), removeListener: (f) => fns.delete(f), hasListener: (f) => fns.has(f), fire: (...a) => { for (const f of fns) f(...a); } };
};

/** A Google Photos tab: signed in when `wiz` is given (the page's own WIZ_global_data). */
export function photosTab({ id = 7, wiz = { SNlM0e: 'at-token', FdrFJe: 'sid', cfb2h: 'bl', eptZe: '/_/PhotosUi/' } } = {}) {
  const dom = new JSDOM('<!doctype html><title>Google Photos</title>', { url: 'https://photos.google.com/', runScripts: 'outside-only' });
  const win = dom.window;
  if (wiz) win.WIZ_global_data = wiz;
  // Node's real fetch, looked up at each call: MSW patches it once its server listens, and answers every request.
  win.fetch = (...a) => globalThis.fetch(...a);
  // and Node's AbortController, which that fetch accepts (jsdom's own is refused by it).
  Object.assign(win, { AbortController: globalThis.AbortController, AbortSignal: globalThis.AbortSignal });
  return { id, windowId: 1, url: 'https://photos.google.com/', status: 'complete', win };
}

/**
 * Installs chrome for app.html. `tabs`: the open Google Photos tabs (photosTab()). `google`: what chrome.mjs's
 * identity() reads. Returns the chrome object, with `tabs.list` to open or close tabs during a test.
 */
export function installPageChrome({ tabs = [], local = {}, google = { flows: [], consented: true } } = {}) {
  const changed = event();
  const chrome = installChrome({ local, identity: identity(google) });
  // chrome.storage.onChanged, fired after each write to an area, with Chrome's { key: { oldValue, newValue } } shape.
  for (const name of ['local', 'session']) {
    const area = chrome.storage[name];
    const { set, remove } = area;
    area.set = async (items) => {
      const before = Object.fromEntries(Object.keys(items).map((k) => [k, area.data[k]]));
      await set(items);
      changed.fire(Object.fromEntries(Object.keys(items).map((k) => [k, { oldValue: before[k], newValue: area.data[k] }])), name);
    };
    area.remove = async (keys) => {
      const gone = [keys].flat().filter((k) => Object.hasOwn(area.data, k)).map((k) => [k, { oldValue: area.data[k] }]);
      await remove(keys);
      if (gone.length) changed.fire(Object.fromEntries(gone), name);
    };
  }
  chrome.storage.onChanged = changed;
  const list = [...tabs];
  const created = [];
  const matches = (pattern, url) => new RegExp(`^${pattern.replace(/[.?+^$()|[\]{}]/g, '\\$&').replace(/\*/g, '.*')}$`).test(url);
  const plain = ({ win, ...t }) => ({ ...t });
  Object.assign(chrome, {
    runtime: { id: EXT_ID, getManifest: () => structuredClone(MANIFEST), getURL: (p) => `chrome-extension://${EXT_ID}/${p}` },
    tabs: {
      list,
      created,
      query: async ({ url } = {}) => list.filter((t) => !url || matches(url, t.url)).map(plain),
      create: async (t) => { created.push(t); return { id: 100 + created.length, ...t }; },
      update: async (id, props) => ({ id, ...props }),
      onRemoved: event(),
      onUpdated: event(),
    },
    windows: { update: async (id, props) => ({ id, ...props }), create: async (w) => ({ id: 2, ...w }) },
    scripting: {
      executeScript: async ({ target, func, args = [] }) => {
        const tab = list.find((t) => t.id === target.tabId);
        if (!tab) throw new Error(`No tab with id: ${target.tabId}.`);
        const fn = tab.win.eval(`(${func.toString()})`);
        const result = await fn(...structuredClone(args));
        return [{ frameId: 0, result: structuredClone(result) }];
      },
    },
    permissions: { request: async () => false, contains: async () => false },
    declarativeNetRequest: { updateSessionRules: async () => {} },
  });
  return chrome;
}
