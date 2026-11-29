// Step 2's queue (lib/queue.js) with the real upload path under it: Google Photos' download, YouTube's resumable
// upload and the records, through MSW and chrome.storage (test/support/upload-world.mjs).
import { test, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { runQueue } from '../../extension/lib/queue.js';
import { StopError } from '../../extension/lib/transfer.js';
import { uploadWorld, sha, CHANNEL } from '../support/upload-world.mjs';

const server = setupServer();
beforeAll(() => { server.listen({ onUnhandledRequest: 'error' }); });
afterEach(() => { server.resetHandlers(); });
afterAll(() => { server.close(); });

const K = (c) => `AF1Qip${c.repeat(5)}`; // a Google Photos key
async function world(opts) {
  const w = uploadWorld(opts);
  server.use(...w.handlers);
  await w.signIn();
  w.states = [];
  w.started = [];
  const ends = new Map(); // key -> a promise that resolves once the queue has taken in how its upload ended
  const ended = (k) => { if (!ends.has(k)) ends.set(k, Promise.withResolvers()); return ends.get(k); };
  /** Lets the held upload of `k` end (with `status`, or arrive), and waits until the queue has taken that in. */
  w.endNow = (k, status) => { w.tube.end(k, status); return ended(k).promise; };
  w.opts = (o = {}) => ({ onState: (k, t) => { w.states.push([k, t]); if (t === 'Uploaded' || t.startsWith('Failed')) ended(k).resolve(); }, onStart: (k, i) => { w.started.push([k, i.inPlaceOf]); }, ...o });
  w.said = (k) => w.states.filter(([x]) => x === k).map(([, t]) => t).filter((t) => t !== 'Uploading');
  return w;
}
const half = (w, k, held, o = {}) => {
  // An earlier try that YouTube holds `held` bytes of, in its own session.
  w.tube.sessions.set('S0', { key: k, size: w.data.get(k).length, got: held ? [w.data.get(k).subarray(0, held)] : [], done: false });
  return { state: 'sending', sessionUri: 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=S0', size: w.data.get(k).length, fileName: `${k}.MOV`, channel: CHANNEL, privacy: 'private', at: 't', ...o };
};

// ---- one by one

test('each video reaches YouTube byte for byte, and its record says what arrived', async () => {
  const w = await world({ sizes: { [K('a')]: 3000, [K('b')]: 2000 } });
  const done = await runQueue([K('a'), K('b')], w.d, w.opts());
  expect(done.map((x) => x.result)).toStrictEqual(['uploaded', 'uploaded']);
  for (const k of [K('a'), K('b')]) {
    expect(sha(w.tube.bytes(k)), `${k} arrived whole`).toBe(sha(w.data.get(k)));
    expect(w.record(k)).toStrictEqual({ state: 'uploaded', id: `id-${k}`, sha256: sha(w.data.get(k)), size: w.data.get(k).length, fileName: `${k}.MOV`, channel: CHANNEL, privacy: 'private', at: '2026-11-30T10:00:00.000Z' });
  }
});

test('each video starts with a fresh sign-in, without a window', async () => {
  const w = await world({ sizes: { [K('a')]: 300, [K('b')]: 200, [K('c')]: 100 } });
  const forced = []; // spy-through: every call goes on to the real sign-in
  const d = { ...w.d, getAuth: (force) => { if (force) forced.push(force); return w.d.getAuth(force); } };
  await runQueue([K('a'), K('b'), K('c')], d, w.opts());
  expect(forced.length, 'a renewal asked for each video').toBe(3);
  expect(w.google.flows.slice(1).every((f) => !f.interactive), 'never a window').toBe(true);
});

test('the record says "sending", with its session, before any byte goes', async () => {
  const w = await world({ sizes: { [K('a')]: 300 } });
  w.tube.hold = true;
  const run = runQueue([K('a')], w.d, w.opts());
  await w.tube.until(() => w.tube.open.has(K('a')));
  expect(w.record(K('a'))).toMatchObject({ state: 'sending', sessionUri: expect.stringContaining('upload_id=S1'), size: 300, channel: CHANNEL });
  w.tube.end(K('a'));
  await run;
});

test('a video already uploaded is never uploaded again', async () => {
  const w = await world({ sizes: { [K('a')]: 300 }, local: { [`upload:${K('a')}`]: { state: 'uploaded', id: 'old', size: 300 } } });
  expect((await runQueue([K('a')], w.d, w.opts())).map((x) => x.result)).toStrictEqual(['skipped']);
  expect(w.said(K('a'))).toStrictEqual(['Already uploaded']);
  expect(w.tube.starts).toStrictEqual([]);
});

test('a video whose earlier try cannot be told is left for YouTube Studio', async () => {
  const w = await world({ sizes: { [K('a')]: 300 }, local: { [`upload:${K('a')}`]: { state: 'uncertain', size: 300 } } });
  expect((await runQueue([K('a')], w.d, w.opts())).map((x) => x.result)).toStrictEqual(['uncertain']);
  expect(w.said(K('a'))).toStrictEqual(['Check YouTube Studio first']);
  expect(w.tube.starts).toStrictEqual([]);
});

test('an interrupted upload goes on in its own session from where YouTube stopped, never a new one', async () => {
  const w = await world({ sizes: { [K('a')]: 5000 } });
  await w.chrome.storage.local.set({ [`upload:${K('a')}`]: half(w, K('a'), 1234) });
  expect((await runQueue([K('a')], w.d, w.opts())).map((x) => x.result)).toStrictEqual(['uploaded']);
  expect(w.tube.starts, 'no new session').toStrictEqual([]);
  expect(sha(w.tube.bytes(K('a')))).toBe(sha(w.data.get(K('a'))));
  expect(w.record(K('a')).sha256, 'the hash covers the whole file').toBe(sha(w.data.get(K('a'))));
});

test('an interrupted upload that YouTube finished is taken as it is, and held back by the gate (no hash)', async () => {
  const w = await world({ sizes: { [K('a')]: 300 } });
  const r = half(w, K('a'), 300);
  Object.assign(w.tube.sessions.get('S0'), { done: true, id: 'yt-late' });
  await w.chrome.storage.local.set({ [`upload:${K('a')}`]: r });
  expect((await runQueue([K('a')], w.d, w.opts())).map((x) => x.result)).toStrictEqual(['recovered']);
  expect(w.said(K('a'))).toStrictEqual(['Preparing', 'Already on YouTube (recovered)']);
  const { sessionUri, ...rest } = r;
  expect(w.record(K('a'))).toStrictEqual({ ...rest, state: 'uploaded', id: 'yt-late', sha256: null, at: '2026-11-30T10:00:00.000Z' });
});

test('an interrupted upload whose session expired is left for YouTube Studio', async () => {
  const w = await world({ sizes: { [K('a')]: 300 } });
  await w.chrome.storage.local.set({ [`upload:${K('a')}`]: half(w, K('a'), 100) });
  w.tube.sessions.get('S0').gone = true;
  expect((await runQueue([K('a')], w.d, w.opts())).map((x) => x.result)).toStrictEqual(['uncertain']);
  expect(w.record(K('a')).state).toBe('uncertain');
  expect(w.tube.starts).toStrictEqual([]);
});

for (const [why, change, said] of [
  ['it was started on another channel', { channel: 'UCother' }, 'Failed: An earlier upload was started on another channel.'],
  ['Google Photos now lists another size', { size: 299 }, 'Failed: Google Photos now lists another size than when it was started, so it was not sent.'],
]) {
  test(`an interrupted upload is not sent when ${why}`, async () => {
    const w = await world({ sizes: { [K('a')]: 300 } });
    await w.chrome.storage.local.set({ [`upload:${K('a')}`]: half(w, K('a'), 100, change) });
    await runQueue([K('a')], w.d, w.opts());
    expect(w.said(K('a')).at(-1)).toBe(said);
    expect(w.tube.bytes(K('a')).length, 'nothing more was sent').toBe(100);
  });
}

test('YouTube is told the title, description and who may watch, as chosen at Move', async () => {
  const k = K('a');
  const w = await world({ sizes: { [k]: 300 }, privacy: { [k]: 'unlisted' }, meta: { [k]: { title: 'Beach day', text: 'With Sam' } } });
  await runQueue([k], w.d, w.opts());
  expect(w.tube.starts.map((s) => [s.video.snippet.title, s.video.snippet.description, s.video.status.privacyStatus, s.size])).toStrictEqual([['Beach day', `With Sam\n\nOriginal file: ${k}.MOV`, 'unlisted', 300]]);
  expect(w.record(k).privacy).toBe('unlisted');
});

test('a try that goes on keeps the visibility it was started with, whatever is chosen now', async () => {
  const k = K('a');
  const w = await world({ sizes: { [k]: 300 }, privacy: { [k]: 'public' } });
  await w.chrome.storage.local.set({ [`upload:${k}`]: half(w, k, 100, { privacy: 'unlisted' }) });
  await runQueue([k], w.d, w.opts());
  expect(w.record(k).privacy).toBe('unlisted');
});

test('nothing is sent when it is not known who may watch it', async () => {
  const k = K('a');
  const w = await world({ sizes: { [k]: 300 }, privacy: { [k]: 'friends' } });
  await runQueue([k], w.d, w.opts());
  expect(w.said(k).at(-1)).toBe('Failed: It is not known who may watch it, so it was not sent.');
  expect(w.tube.starts).toStrictEqual([]);
});

test('nothing is sent when Google Photos does not hold the Original quality', async () => {
  const k = K('a');
  const w = await world({ sizes: { [k]: 300 } });
  server.use(http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', ({ request }) => {
    if (new URL(request.url).searchParams.get('rpcids') !== 'fDcn4b') return undefined;
    const x = Object.assign(Array(32).fill(null), { 0: k, 2: `${k}.MOV`, 3: Date.UTC(2026, 10, 20), 4: 0, 5: 300, 6: 2160, 7: 3840, 11: 'contentAAAAAxxxxxxxxxxxxxxxx', 19: [], 30: [1, 1, 1] });
    const env = JSON.stringify([['wrb.fr', 'fDcn4b', JSON.stringify([x]), null, null, null, 'generic']]);
    return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`);
  }));
  await runQueue([k], w.d, w.opts());
  expect(w.said(k).at(-1)).toBe('Failed: Not Original quality in Google Photos.');
  expect(w.tube.starts).toStrictEqual([]);
});

// ---- when something goes wrong

test('one that fails is reported, and the next one goes', async () => {
  const w = await world({ sizes: { [K('a')]: 300, [K('b')]: 200 } });
  w.tube.hold = true;
  const run = runQueue([K('a'), K('b')], w.d, w.opts());
  await w.tube.until(() => w.tube.open.size === 2);
  w.tube.end(K('a'), 404);
  w.tube.end(K('b'));
  expect((await run).map((x) => [x.key, x.result])).toStrictEqual([[K('a'), 'failed'], [K('b'), 'uploaded']]);
  expect(w.said(K('a')).at(-1)).toBe('Failed: The YouTube upload session expired.');
});

test('the daily limit stops the queue: nothing else starts, and none is called failed', async () => {
  const w = await world({ sizes: { [K('a')]: 300, [K('b')]: 200, [K('c')]: 100 } });
  w.tube.refuseStart = 'The user has exceeded the number of videos they may upload.';
  await expect(runQueue([K('a'), K('b'), K('c')], w.d, w.opts())).rejects.toThrow(StopError);
  expect(w.states.filter(([, t]) => t.startsWith('Failed'))).toStrictEqual([]);
  expect(w.tube.starts.length, 'the two lanes each asked once, then stopped').toBe(2);
});

test('three failures in a row stop the queue', async () => {
  const w = await world({ sizes: Object.fromEntries('abcde'.split('').map((c, i) => [K(c), 500 - i * 10])) });
  w.tube.hold = true;
  const run = runQueue([...w.data.keys()], w.d, w.opts());
  const failed = [];
  for (let i = 0; i < 3; i++) {
    await w.tube.until(() => w.tube.open.size > 0);
    const [k] = w.tube.open.keys();
    failed.push(k);
    await w.endNow(k, 404);
  }
  await expect(run).rejects.toThrow('Three videos in a row failed, so the queue stopped.');
  expect(w.states.filter(([, t]) => t.startsWith('Failed')).map(([k]) => k), 'the three, in the order they ended').toStrictEqual(failed);
  expect(w.tube.starts.length, 'the two first, one in place of each of the first two failures, and no more').toBe(4);
});

test('one that arrives between failures starts the count again', async () => {
  const w = await world({ sizes: Object.fromEntries('abcdef'.split('').map((c, i) => [K(c), 600 - i * 10])) });
  w.tube.hold = true;
  const run = runQueue([...w.data.keys()], w.d, w.opts());
  for (const status of [404, 404, undefined, 404, 404, 404]) { // fail, fail, arrive, fail, fail: still going
    await w.tube.until(() => w.tube.open.size > 0);
    await w.endNow([...w.tube.open.keys()][0], status);
  }
  await expect(run).rejects.toThrow('Three videos in a row failed, so the queue stopped.');
  expect(w.states.filter(([, t]) => t === 'Uploaded').length).toBe(1);
  expect(w.states.filter(([, t]) => t.startsWith('Failed')).length, 'five failed, but never three in a row before the last').toBe(5);
});

// ---- two at a time (v56)

test('one lane takes the biggest, the other the smallest; each takes the next from its own end', async () => {
  const sizes = { [K('a')]: 500, [K('b')]: 100, [K('c')]: 300, [K('d')]: 400, [K('e')]: 200 };
  const w = await world({ sizes });
  w.tube.hold = true;
  const run = runQueue([K('c'), K('a'), K('e'), K('b'), K('d')], w.d, w.opts()); // the order given does not matter
  const open = () => [...w.tube.open.keys()].sort();
  await w.tube.until(() => w.tube.open.size === 2);
  expect(open(), 'the biggest and the smallest first').toStrictEqual([K('a'), K('b')]);
  w.tube.end(K('b'));
  await w.tube.until(() => w.tube.open.has(K('e')));
  expect(open()).toStrictEqual([K('a'), K('e')]);
  w.tube.end(K('a'));
  await w.tube.until(() => w.tube.open.has(K('d')));
  expect(open()).toStrictEqual([K('d'), K('e')]);
  w.tube.end(K('e'));
  await w.tube.until(() => w.tube.open.has(K('c')));
  w.tube.end(K('c')); w.tube.end(K('d'));
  expect((await run).map((x) => x.result)).toStrictEqual(Array(5).fill('uploaded'));
  expect(w.started.map(([k]) => k)).toStrictEqual([K('a'), K('b'), K('e'), K('d'), K('c')]);
});

test('never more than two at once, and one lane when one is left', async () => {
  const sizes = Object.fromEntries('abcdef'.split('').map((c, i) => [K(c), (i + 1) * 10]));
  const w = await world({ sizes });
  w.tube.hold = true;
  const run = runQueue(Object.keys(sizes), w.d, w.opts());
  const seen = [];
  for (let n = 0; n < 6; n++) {
    await w.tube.until(() => w.tube.open.size === Math.min(2, 6 - n));
    seen.push(w.tube.open.size);
    w.tube.end([...w.tube.open.keys()][0]);
  }
  await run;
  expect(seen).toStrictEqual([2, 2, 2, 2, 2, 1]);
});

test('a stop from one lane stops both; the other stays half sent and is not a failure', async () => {
  const w = await world({ sizes: { [K('a')]: 500, [K('b')]: 100, [K('c')]: 300 } });
  w.tube.hold = true;
  const run = runQueue([K('a'), K('b'), K('c')], w.d, w.opts());
  await w.tube.until(() => w.tube.open.size === 2);
  w.tube.refuseStart = 'quota';
  w.tube.end(K('b'));
  await expect(run).rejects.toThrow(StopError);
  expect(w.tube.starts.map((x) => x.key), 'the small lane asked for the next one, and was refused').toStrictEqual([K('a'), K('b'), K('c')]);
  expect(w.record(K('a')).state, 'the big one waits to continue').toBe('sending');
  expect(w.states.filter(([, t]) => t.startsWith('Failed'))).toStrictEqual([]);
});

test('Stop stops both lanes; both stay half sent, and Continue goes on in their own sessions', async () => {
  const w = await world({ sizes: { [K('a')]: 500, [K('b')]: 100 } });
  w.tube.hold = true;
  const ac = new AbortController();
  const run = runQueue([K('a'), K('b')], w.d, w.opts({ signal: ac.signal }));
  await w.tube.until(() => w.tube.open.size === 2);
  ac.abort();
  await expect(run).rejects.toThrow();
  expect([w.record(K('a')).state, w.record(K('b')).state]).toStrictEqual(['sending', 'sending']);
  expect(w.states.filter(([, t]) => t.startsWith('Failed'))).toStrictEqual([]);
  w.tube.hold = false;
  const starts = w.tube.starts.length;
  expect((await runQueue([K('a'), K('b')], w.d, w.opts())).map((x) => x.result)).toStrictEqual(['uploaded', 'uploaded']);
  expect(w.tube.starts.length, 'no second copy').toBe(starts);
  expect([K('a'), K('b')].map((k) => w.tube.sessionsOf(k).length)).toStrictEqual([1, 1]);
});

test('Stop while a video is being prepared starts no session for it', async () => {
  const w = await world({ sizes: { [K('a')]: 300 } });
  const ac = new AbortController();
  const d = { ...w.d, getDetails: async (k) => { const x = await w.d.getDetails(k); ac.abort(); return x; } };
  await expect(runQueue([K('a')], d, w.opts({ signal: ac.signal }))).rejects.toThrow();
  expect(w.tube.starts).toStrictEqual([]);
  expect(w.record(K('a'))).toBe(undefined);
});
