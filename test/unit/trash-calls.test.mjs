// What deleting asks of Google Photos, end to end (lib/trash.js on the real photos.js, youtube.js and records.js,
// through delete-world.mjs). The owner's rule: the app only moves videos to the trash, one call each, and never
// touches an album, the locked folder or the trash itself. So a full run may use only the reading calls and the one
// trash call, and every call it makes is counted here.
import { test, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { trashSeveral } from '../../extension/lib/trash.js';
import { deleteWorld, ytVideo, cid, SHA, CHANNEL } from '../support/delete-world.mjs';

const server = setupServer();
beforeAll(() => { server.listen({ onUnhandledRequest: 'error' }); });
afterEach(() => { server.resetHandlers(); });
afterAll(() => { server.close(); });

const A = 'AF1QipAAAA1'; const B = 'AF1QipBBBB2'; const C = 'AF1QipCCCC3';
const SIZE = 1_000_000;
const asked = (key, kind, o = {}) => ({ key, fileName: `${key}.MOV`, size: SIZE, duration: 5000, kind, ...o });

/** A moved, a moved one in a shared album (said yes to), and C sent to Delete with no copy. */
async function world() {
  const w = deleteWorld({
    videos: [
      { key: A, name: `${A}.MOV`, size: SIZE, albums: [['AF1QipAlbum2', 'Mine', false]] },
      { key: B, name: `${B}.MOV`, size: SIZE, albums: [['AF1QipAlbum1', 'Trip', true]] },
      { key: C, name: `${C}.MOV`, size: SIZE },
    ],
    local: {
      ...Object.fromEntries([A, B].map((k) => [`upload:${k}`, { state: 'uploaded', id: `yt-${k}`, channel: CHANNEL, size: SIZE, sha256: SHA, privacy: 'private', fileName: `${k}.MOV` }])),
      [`mark:${C}`]: { decision: 'bare', at: 't' },
    },
  });
  for (const k of [A, B]) w.tube.videos.set(`yt-${k}`, ytVideo(`yt-${k}`, SIZE));
  server.use(...w.handlers);
  await w.signIn();
  return w;
}

test('a full delete of several asks Google Photos only to read, and to move each one to the trash once', async () => {
  const w = await world();
  const r = await trashSeveral([asked(A, 'moved'), asked(B, 'moved', { sharedOk: true }), asked(C, 'bare')], w.calls);
  expect([r.went.map((x) => x.key), r.why], 'the whole run went through').toStrictEqual([[A, B, C], null]);
  expect(w.site.trashCalls, 'one trash call each, with its own content id').toStrictEqual([cid(A), cid(B), cid(C)]);
  expect([...new Set(w.site.calls)].sort(), 'no call but the reading ones and the trash').toStrictEqual(['VrseUb', 'XwAOJf', 'fDcn4b', 'lcxiM', 'zy0IHe']);
  expect(w.site.calls.filter((c) => c === 'XwAOJf').length).toBe(3);
});
