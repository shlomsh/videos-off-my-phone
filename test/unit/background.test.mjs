// The service worker (background.js), loaded once as Chrome loads it, with Chrome's events from the stand-in.
import { test, expect } from 'vitest';
import { installChrome } from '../support/chrome.mjs';

const event = () => { const fns = []; return { addListener: (f) => fns.push(f), fire: (...a) => Promise.all(fns.map((f) => f(...a))) }; };
const local = {};
const chrome = installChrome({ local });
const alarms = [];
const opened = [];
Object.assign(chrome, {
  action: { onClicked: event() },
  runtime: { onInstalled: event(), onStartup: event(), getURL: (p) => `chrome-extension://id/${p}` },
  alarms: { create: (name, info) => { alarms.push([name, info]); }, onAlarm: event() },
  tabs: { create: async (t) => { opened.push(t.url); } },
});
// Each run of the 30-day rule ends with a write; this resolves at the next one (the real write still happens).
const { set } = chrome.storage.local;
let wrote = Promise.withResolvers();
chrome.storage.local.set = async (items) => { await set(items); wrote.resolve(); };
await import('../../extension/background.js');

const OLD = '2020-01-01T00:00:00.000Z';
const stale = () => { local['upload:K'] = { state: 'uploaded', id: 'y', channel: 'UC', size: 5, at: OLD }; wrote = Promise.withResolvers(); };
const forgotten = () => local['upload:K'];

for (const when of ['onInstalled', 'onStartup']) {
  test(`at ${when}, the daily 30-day rule is set, and run once now`, async () => {
    alarms.length = 0;
    stale();
    await chrome.runtime[when].fire();
    await wrote.promise;
    expect(alarms).toStrictEqual([['forget-stale', { delayInMinutes: 1, periodInMinutes: 24 * 60 }]]);
    expect(forgotten()).toStrictEqual({ state: 'uploaded', size: 5, at: OLD, forgotten: true });
  });
}

test('the daily alarm runs the 30-day rule', async () => {
  stale();
  await chrome.alarms.onAlarm.fire({ name: 'forget-stale' });
  await wrote.promise;
  expect(forgotten().forgotten).toBe(true);
});

test('another alarm does not run it', async () => {
  stale();
  await chrome.alarms.onAlarm.fire({ name: 'other' });
  expect(forgotten().id, 'still has its YouTube details').toBe('y');
});

for (const [from, tab, want] of [
  ['a video page of Google Photos', { url: 'https://photos.google.com/photo/AF1QipKey1', id: 4 }, 'chrome-extension://id/app.html?key=AF1QipKey1&tab=4'],
  ['the Google Photos library', { url: 'https://photos.google.com/', id: 4 }, 'chrome-extension://id/app.html?tab=4'],
  ['another site', { url: 'https://example.com/AF1QipKey1', id: 4 }, 'chrome-extension://id/app.html?'],
]) {
  test(`the toolbar button opens the app from ${from}`, async () => {
    opened.length = 0;
    await chrome.action.onClicked.fire(tab);
    expect(opened).toStrictEqual([want]);
  });
}
