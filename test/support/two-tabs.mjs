// Google Photos tabs open before the app page (the release manager's scenes w1 to w4, 30 Nov 2026).
// Tab A is opened first, so it has the lower id; tab B is his own library. The app page is opened with no ?tab=,
// except in w4, where it is opened from his tab (?tab= of B, as background.js gives it).
// Tab A at /u/1/ is another account: its page sends its calls to /u/1/_/PhotosUi/, as the live site does, and they
// are answered here with an empty library and counted, so a read that went to the wrong tab shows in `otherCalls`.
import { http, HttpResponse } from 'msw';
import { JSDOM } from 'jsdom';
import { openPage } from './page.mjs';
import { photosTab } from './chrome-page.mjs';
import { videosOf } from './photos-site.mjs';

const WIZ = { SNlM0e: 'at-token', FdrFJe: 'sid', cfb2h: 'bl', eptZe: '/_/PhotosUi/' };
export const U1 = 'AF1QipU1', N1 = 'AF1QipN1', S1 = 'AF1QipS1', M1 = 'AF1QipM1', X1 = 'AF1QipX1';
const at = '2026-11-29T10:00:00.000Z';
const STORED = {
  [`mark:${N1}`]: { decision: 'bare', at }, [`mark:${S1}`]: { decision: 'bare', at },
  [`go:${M1}`]: { at },
};
const LIBRARY = videosOf([
  { key: U1, name: 'IMG_0201.MOV', size: 1_500_000_000 },
  { key: N1, name: 'IMG_0202.MOV', size: 1_200_000_000 },
  { key: S1, name: 'IMG_0203.MOV', size: 900_000_000 },
  { key: M1, name: 'IMG_0204.MOV', size: 600_000_000 },
]);

/** A Google Photos tab at any address of photos.google.com, signed in when `wiz` is given. */
function tabAt({ id, url, wiz }) {
  const win = new JSDOM('<!doctype html><title>Google Photos</title>', { url, runScripts: 'outside-only' }).window;
  if (wiz) win.WIZ_global_data = wiz;
  win.fetch = (...a) => globalThis.fetch(...a);
  Object.assign(win, { AbortController: globalThis.AbortController, AbortSignal: globalThis.AbortSignal });
  return { id, windowId: 1, url, status: 'complete', win };
}

/**
 * a: 'signed-out' (w1: A is signed out), 'other-account' (w2: A is another account, signed in), or 'own-signed-out'
 * (w4: A is another account, signed in, and his own tab B is signed out, the one the app was opened from).
 * Returns openPage's page plus otherCalls (rpc ids sent to tab A's account).
 */
export function twoTabs(a) {
  if (a === 'own-signed-out') history.replaceState(null, '', '?tab=7');
  const page = openPage({ videos: LIBRARY, stored: STORED });
  const tabA = a === 'signed-out'
    ? tabAt({ id: 3, url: 'https://photos.google.com/', wiz: null })
    : tabAt({ id: 3, url: 'https://photos.google.com/u/1/', wiz: { ...WIZ, SNlM0e: 'other-at', eptZe: '/u/1/_/PhotosUi/' } });
  page.chrome.tabs.list.splice(0, page.chrome.tabs.list.length, tabA, photosTab({ id: 7, wiz: a === 'own-signed-out' ? null : undefined }));
  const otherCalls = [];
  page.server.use(http.post('https://photos.google.com/u/1/_/PhotosUi/data/batchexecute', ({ request }) => {
    const id = new URL(request.url).searchParams.get('rpcids');
    otherCalls.push(id);
    const d = id === 'lcxiM' || id === 'zy0IHe' ? JSON.stringify([[], null]) : null;
    const env = JSON.stringify([['wrb.fr', id, d, null, null, null, 'generic']]);
    return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`, { headers: { 'content-type': 'application/json; charset=utf-8' } });
  }));
  return { ...page, otherCalls };
}

/** w3: one Google Photos tab, his own and signed in, and a Delete choice saved for X1, which this library does not have. */
export function oneTab() {
  return openPage({ videos: LIBRARY, stored: { ...STORED, [`mark:${X1}`]: { decision: 'bare', at } } });
}
