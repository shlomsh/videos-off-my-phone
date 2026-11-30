// Uploading, with every collaborator real: lib/queue.js drives lib/youtube.js, lib/transfer.js and lib/photos.js
// (in a Google Photos tab from chrome-page.mjs) and lib/records.js on chrome.storage. MSW plays Google Photos
// (photos-site.mjs, plus the download address and the bytes) and YouTube's resumable upload, which keeps the bytes
// it was sent, so a test can compare them. `d` is put together the way app.js's step 2 does it, from the same modules.
//
// A test may hold an upload's last part open (`hold`), to end uploads in the order it wants: `tube.open` has the
// keys being held, `until(cond)` resolves when a held part arrives or ends, `tube.end(key)` lets it finish, and
// `tube.end(key, status)` answers with that status instead.
import { http, HttpResponse } from 'msw';
import { createHash, randomBytes } from 'node:crypto';
import * as photos from '../../extension/lib/photos.js';
import * as yt from '../../extension/lib/youtube.js';
import { streamToSession, probeSession } from '../../extension/lib/transfer.js';
import { getRecord, setRecord } from '../../extension/lib/records.js';
import { installPageChrome, photosTab } from './chrome-page.mjs';
import { photosSite } from './photos-site.mjs';

export const CLIENT = 'client';
export const CHANNEL = 'UCmine';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos';
export const sha = (b) => createHash('sha256').update(b).digest('hex');

/** YouTube's resumable uploads: sessions by id, each with its key, metadata, and the bytes it holds. Also used by the page scenes. */
export function resumable(nameToKey) {
  const tube = { sessions: new Map(), open: new Map(), waiters: new Set(), starts: [], refuseStart: null, hold: false, finished: new Map(), n: 0 };
  const changed = () => { for (const x of [...tube.waiters]) if (x.cond()) { tube.waiters.delete(x); x.resolve(); } };
  tube.until = (cond) => { if (cond()) return Promise.resolve(); const p = Promise.withResolvers(); tube.waiters.add({ cond, resolve: p.resolve }); return p.promise; };
  tube.end = (key, status) => { const h = tube.open.get(key); tube.open.delete(key); h.resolve(status); };
  tube.bytes = (key) => Buffer.concat([...tube.sessions.values()].filter((s) => s.key === key).flatMap((s) => s.got));
  tube.sessionsOf = (key) => [...tube.sessions.values()].filter((s) => s.key === key);
  const holds = (s) => s.got.reduce((n, b) => n + b.length, 0);
  const incomplete = (s) => new HttpResponse(null, { status: 308, headers: holds(s) ? { range: `bytes=0-${holds(s) - 1}` } : {} });
  tube.handlers = [
    http.post(UPLOAD, async ({ request }) => {
      const video = await request.json();
      const key = nameToKey(/Original file: (.+)$/.exec(video.snippet.description)?.[1]);
      tube.starts.push({ key, video, size: Number(request.headers.get('x-upload-content-length')) });
      if (tube.refuseStart) return HttpResponse.json({ error: { message: tube.refuseStart, errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 });
      const id = `S${++tube.n}`;
      tube.sessions.set(id, { key, size: Number(request.headers.get('x-upload-content-length')), got: [], done: false });
      return new HttpResponse(null, { headers: { location: `${UPLOAD}?uploadType=resumable&upload_id=${id}` } });
    }),
    http.put(UPLOAD, async ({ request }) => {
      const s = tube.sessions.get(new URL(request.url).searchParams.get('upload_id'));
      if (!s || s.gone) return new HttpResponse(null, { status: 404 });
      const range = request.headers.get('content-range');
      if (range.startsWith('bytes */')) return s.done ? HttpResponse.json({ id: s.id }) : incomplete(s);
      const [, a, b] = /bytes (\d+)-(\d+)\//.exec(range).map(Number);
      const body = Buffer.from(await request.arrayBuffer());
      if (a !== holds(s) || b - a + 1 !== body.length) return new HttpResponse('bad range', { status: 400 });
      if (tube.hold && b + 1 === s.size) {
        const p = Promise.withResolvers();
        tube.open.set(s.key, p);
        changed();
        const status = await p.promise;
        changed();
        if (status) return new HttpResponse(null, { status });
      }
      s.got.push(body);
      if (holds(s) < s.size) return incomplete(s);
      s.done = true; s.id = `id-${s.key}`;
      return HttpResponse.json({ id: s.id });
    }),
  ];
  return tube;
}

/** Google Photos' download address for a video (pLFTfd) and its bytes, with Range, from `data` (key -> bytes). */
export function downloads(data) {
  const download = 'https://video-downloads.googleusercontent.com';
  return [
    http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', async ({ request }) => {
      if (new URL(request.url).searchParams.get('rpcids') !== 'pLFTfd') return undefined;
      const [[key]] = JSON.parse(JSON.parse(new URLSearchParams(await request.text()).get('f.req'))[0][0][1]);
      const env = JSON.stringify([['wrb.fr', 'pLFTfd', JSON.stringify([`${download}/${key}`]), null, null, null, 'generic']]);
      return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`);
    }),
    http.get(`${download}/:key`, ({ request, params }) => {
      const all = data.get(params.key);
      const from = Number(/bytes=(\d+)-/.exec(request.headers.get('range') ?? '')?.[1] ?? 0);
      return new HttpResponse(all.subarray(from), { status: 206, headers: { 'content-type': 'video/quicktime', 'content-length': String(all.length - from), 'content-range': `bytes ${from}-${all.length - 1}/${all.length}` } });
    }),
  ];
}

/**
 * sizes: key -> bytes in Google Photos. local: chrome.storage.local to start with. privacy: key -> the choice at Move.
 * Returns { site, tube, chrome, google (the sign-in flows), data, d, handlers, signIn, record }.
 */
export function uploadWorld({ sizes, local = {}, privacy = {}, meta = {} }) {
  const keys = Object.keys(sizes);
  const data = new Map(keys.map((k) => [k, randomBytes(sizes[k])]));
  const name = (k) => `${k}.MOV`;
  const site = photosSite(keys.map((k, i) => ({ key: k, name: name(k), size: sizes[k], at: Date.UTC(2026, 10, 20) - i * 86_400_000, length: 5000 })));
  const tube = resumable((n) => keys.find((k) => name(k) === n));
  const tab = photosTab();
  const google = { flows: [], consented: true };
  const chrome = installPageChrome({ tabs: [tab], local: structuredClone(local), google });
  const handlers = [
    http.get('https://www.googleapis.com/youtube/v3/channels', () => HttpResponse.json({ items: [{ id: CHANNEL, snippet: { title: 'Mine' } }] })),
    ...downloads(data), ...site.handlers, ...tube.handlers,
  ];
  const getAuth = (force) => yt.getToken(CLIENT, force);
  const d = {
    channelId: CHANNEL,
    now: () => '2026-11-30T10:00:00.000Z',
    sizeOf: (k) => sizes[k],
    getRecord, setRecord, getAuth,
    getDetails: (k) => photos.getDetails(tab.id, k),
    probe: async (r, signal) => probeSession({ sessionUri: r.sessionUri, size: r.size, token: await getAuth(false), signal }),
    privacyOf: (k) => privacy[k] ?? 'private',
    metaOf: (k) => meta[k] ?? null,
    startSession: (x, p, m) => yt.startSession(CLIENT, yt.buildVideo({ ...x, privacy: p, madeForKids: false, meta: m }), { size: x.size, type: 'video/quicktime' }),
    // retryMs: 1, so a retried part does not wait a second; the wait itself is not what is tested.
    stream: ({ details, key, sessionUri, from, onProgress, signal }) => streamToSession({ size: details.size, from, signal, sessionUri, getAuth, onProgress, retryMs: 1, getUrl: () => photos.getDownloadUrl(tab.id, key) }),
  };
  return { site, tube, chrome, google, data, d, handlers, signIn: () => yt.signIn(CLIENT), record: (k) => chrome.storage.local.data[`upload:${k}`] };
}
