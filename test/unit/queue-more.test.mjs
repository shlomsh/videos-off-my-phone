// Rules of step 2's queue (lib/queue.js) that upload.test.mjs does not cover, on the same real upload path
// (test/support/upload-world.mjs): a key given twice, a half-sent one that YouTube cannot be asked about, one that
// fails while it goes on, the choice written before any byte, going on from byte 0, and a try from before the choice existed.
import { test, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { runQueue } from '../../extension/lib/queue.js';
import { uploadWorld, CHANNEL } from '../support/upload-world.mjs';

const server = setupServer();
beforeAll(() => { server.listen({ onUnhandledRequest: 'error' }); });
afterEach(() => { server.resetHandlers(); });
afterAll(() => { server.close(); });

const A = 'AF1QipAAAAA'; const B = 'AF1QipBBBBB';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos';
async function world(opts) {
  const w = uploadWorld(opts);
  server.use(...w.handlers);
  await w.signIn();
  return w;
}
/** An earlier try of `k` that YouTube holds `held` bytes of, in its own session S0; `o` changes the record. */
const half = (w, k, held, o = {}) => {
  w.tube.sessions.set('S0', { key: k, size: w.data.get(k).length, got: [w.data.get(k).subarray(0, held)], done: false });
  return { state: 'sending', sessionUri: `${UPLOAD}?uploadType=resumable&upload_id=S0`, size: w.data.get(k).length, fileName: `${k}.MOV`, channel: CHANNEL, privacy: 'private', at: 't', ...o };
};

test('a key given twice is uploaded once, in one session', async () => {
  const w = await world({ sizes: { [A]: 300, [B]: 200 } });
  const done = await runQueue([A, B, A, A], w.d);
  expect([done.map((x) => [x.key, x.result]).sort(), w.tube.starts.map((s) => s.key).sort()]).toStrictEqual([[[A, 'uploaded'], [B, 'uploaded']], [A, B]]);
});

test('a half-sent one is not sent when YouTube does not answer about it, and its record waits as it was', async () => {
  const w = await world({ sizes: { [A]: 300 } });
  const r = half(w, A, 100);
  await w.chrome.storage.local.set({ [`upload:${A}`]: r });
  server.use(http.put(UPLOAD, ({ request }) => (request.headers.get('content-range').startsWith('bytes */') ? new HttpResponse(null, { status: 500 }) : undefined)));
  const done = await runQueue([A], w.d);
  expect([done, w.tube.bytes(A).length, w.tube.starts, w.record(A)]).toStrictEqual([[{ key: A, result: 'failed' }], 100, [], r]);
});

test('one that fails while it goes on keeps its record, so YouTube is asked again next time', async () => {
  const w = await world({ sizes: { [A]: 300 } });
  const r = half(w, A, 100);
  await w.chrome.storage.local.set({ [`upload:${A}`]: r });
  w.tube.hold = true;
  const run = runQueue([A], w.d);
  await w.tube.until(() => w.tube.open.has(A));
  w.tube.end(A, 400);
  expect([await run, w.tube.starts, w.record(A)]).toStrictEqual([[{ key: A, result: 'failed' }], [], r]);
});

test('the record carries the choice of who may watch before any byte goes', async () => {
  const w = await world({ sizes: { [A]: 300 }, privacy: { [A]: 'unlisted' } });
  w.tube.hold = true;
  const run = runQueue([A], w.d);
  await w.tube.until(() => w.tube.open.has(A));
  const before = w.record(A);
  w.tube.end(A);
  await run;
  expect([before.state, before.privacy, w.record(A).privacy]).toStrictEqual(['sending', 'unlisted', 'unlisted']);
});

test('a half-sent one that YouTube holds nothing of goes on from the first byte in its own session', async () => {
  const w = await world({ sizes: { [A]: 300 } });
  await w.chrome.storage.local.set({ [`upload:${A}`]: half(w, A, 0) });
  expect([await runQueue([A], w.d), w.tube.starts, w.tube.sessionsOf(A).length, w.tube.bytes(A).equals(w.data.get(A))]).toStrictEqual([[{ key: A, result: 'uploaded' }], [], 1, true]);
});

test('a try from before the choice existed goes on as Private, whatever is chosen now', async () => {
  const w = await world({ sizes: { [A]: 300 }, privacy: { [A]: 'public' } });
  const { privacy: _none, ...old } = half(w, A, 100);
  await w.chrome.storage.local.set({ [`upload:${A}`]: old });
  await runQueue([A], w.d);
  expect([w.tube.starts, w.record(A).state, w.record(A).privacy]).toStrictEqual([[], 'uploaded', 'private']);
});
