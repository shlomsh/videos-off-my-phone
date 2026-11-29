// Google Photos as the app reads it (lib/photos.js): the batchexecute calls and the picture host, answered by MSW
// in the shapes the live site gave (re-checked by the app session's Chromium scenes against lib/photos.js).
// A test holds `site` and changes what Google Photos has; `site.calls` lists every call by its rpc id.
import { http, HttpResponse } from 'msw';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
export const cid = (k) => `content${k}xxxxxxxxxxxxxxxxxxxxxxxxx`.slice(0, 27);
const thumb = (k) => `https://photos.fife.usercontent.google.com/${k}`;
const DAY = 86_400_000;

/** videos: [{ key, name, size, at (ms), length (ms), albums: [[albumKey, title, shared]] }] */
export function photosSite(videos) {
  const site = { videos, trashed: new Set(), calls: [], trashCalls: [] };
  const by = (k) => site.videos.find((v) => v.key === k && !site.trashed.has(v.key));
  const answer = (id, d) => {
    const env = JSON.stringify([['wrb.fr', id, d === null ? null : JSON.stringify(d), null, null, null, 'generic']]);
    return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`, { headers: { 'content-type': 'application/json; charset=utf-8' } });
  };
  const calls = {
    lcxiM: () => [site.videos.filter((v) => !site.trashed.has(v.key)).map((v) => [v.key, [thumb(v.key)], v.at, cid(v.key), 7_200_000, 0, 0, [[1]], null, null, null, null, null, { 76647426: [v.length ?? 5000] }]), null],
    EWgK9e: (arg) => [[null, arg[0][0][0].map(([k]) => { const v = by(k); const x = []; x[3] = v.name; x[9] = v.size; x.push([1, v.size, 2]); return [k, x]; })]],
    fDcn4b: ([k]) => {
      const v = by(k);
      if (!v) return null;
      const x = Array(32).fill(null);
      Object.assign(x, { 0: v.key, 2: v.name, 3: v.at, 4: 7_200_000, 5: v.size, 6: 2160, 7: 3840, 11: cid(v.key), 30: [1, 1, 2] });
      x[19] = (v.albums ?? []).map(([ak, title, shared]) => [ak, { 72930366: [null, title, null, 12, shared, null] }]);
      return [x];
    },
    VrseUb: ([k]) => { const v = by(k); return v ? [[v.key, [thumb(v.key)], 1, cid(v.key), { 76647426: [v.length ?? 5000] }]] : null; },
    zy0IHe: () => [site.videos.filter((v) => site.trashed.has(v.key)).map((v) => [v.key, ['x'], 1, cid(v.key)]), null],
    XwAOJf: (arg) => { site.trashCalls.push(...arg[2]); for (const c of arg[2]) for (const v of site.videos) if (cid(v.key) === c) site.trashed.add(v.key); return []; },
  };
  site.handlers = [
    http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', async ({ request }) => {
      const id = new URL(request.url).searchParams.get('rpcids');
      const arg = JSON.parse(JSON.parse(new URLSearchParams(await request.text()).get('f.req'))[0][0][1]);
      site.calls.push(id);
      if (!calls[id]) return new HttpResponse('unknown call', { status: 400 });
      return answer(id, calls[id](arg));
    }),
    http.get('https://photos.fife.usercontent.google.com/:pic', () => new HttpResponse(PNG, { headers: { 'content-type': 'image/png' } })),
  ];
  return site;
}

/** A few videos, newest first one day apart, from a fixed day. Sizes in bytes. */
export const videosOf = (list, from = Date.UTC(2026, 10, 20, 12)) => list.map((v, i) => ({ at: from - i * DAY, length: 5000, ...v }));
