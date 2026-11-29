// Canvas v53: the step 2 page after Stop, and "Put them back in Choose".
import { test, expect } from 'vitest';
import { putBackPlan, runQueue } from '../../extension/lib/queue.js';
import { unsafeReasons } from '../../extension/lib/gate.js';
import { stoppedWords, STOPPED } from '../../extension/ui/text.js';
import { stopTally, rowState, placeOf, shownPlace } from '../../extension/ui/rows.js';

const half = () => ({ state: 'sending', sessionUri: 'https://up/u1', size: 100, fileName: 'a.MOV', channel: 'ch', privacy: 'unlisted', at: 's' });

test('the stopped page counts only the waiting ones in its heading', () => {
  expect(stoppedWords({ waiting: 4, up: 2, total: 6 })).toStrictEqual({
    head: 'You stopped. 4 videos are waiting.', sub: '2 of 6 are on YouTube.', small: '2 of 6 sent',
  });
  expect(stoppedWords({ waiting: 1, up: 0, total: 1 }).head).toBe('You stopped. 1 video is waiting.');
  expect(stoppedWords({ waiting: 5, up: 1, total: 6 }).sub).toBe('1 of 6 is on YouTube.');
  expect(stoppedWords({ waiting: 5, up: 0, total: 5 }).small).toBe('0 of 5 sent');
  for (const n of [1, 3, 12]) expect(!/Uploading stopped/.test(Object.values(stoppedWords({ waiting: n, up: 0, total: n })).join(' '))).toBeTruthy();
});

test('the stopped page words, as approved', () => {
  expect(STOPPED.note).toBe('The half-sent one carries on where it stopped.');
  expect(STOPPED.half).toBe('It was half sent. It carries on where it stopped.');
  expect(STOPPED.waits).toBe('It waits until you continue.');
  expect(STOPPED.back).toBe('Put them back in Choose');
  expect(STOPPED.bar(4)).toBe('4 put back in Choose.');
  expect(STOPPED.bar(1)).toBe('1 put back in Choose.');
});

test('"2 of 6" counts what was moved together, by the records now', () => {
  const of = new Map([
    ['a', { size: 100, up: true }], ['b', { size: 100, up: true }], ['c', { size: 200, half: true }],
    ['d', { size: 300 }], ['e', { size: 200 }], ['f', { size: 100 }],
  ]);
  const t = stopTally(['a', 'b', 'c', 'd', 'e', 'f'], (k) => of.get(k), { key: 'c', bytes: 100 });
  expect(t).toStrictEqual({ up: 2, total: 6, pct: 30 }); // (100 + 100 + 100) of 1000
  // Videos moved later on their own are not in the batch, so the line stays the same.
  expect(stopTally(['a', 'b', 'c', 'd', 'e', 'f', 'a'], (k) => of.get(k), { key: 'c', bytes: 100 })).toStrictEqual(t);
  // The half-sent bytes count only while it is still half sent (not after it was put back).
  of.set('c', { size: 200 });
  expect(stopTally([...of.keys()], (k) => of.get(k), { key: 'c', bytes: 100 }).pct).toBe(20);
  // Never more than 100, never from an unknown size.
  expect(stopTally(['x'], () => ({ size: 10, half: true }), { key: 'x', bytes: 99 }).pct).toBe(100);
  expect(stopTally(['x'], () => undefined)).toStrictEqual({ up: 0, total: 1, pct: 0 });
});

test('put back drops a half-sent upload only when YouTube holds part of it', () => {
  expect(putBackPlan(half(), { state: 'incomplete', offset: 40 }, 'ch', 't')).toStrictEqual({ do: 'drop' });
  expect(putBackPlan(half(), { state: 'incomplete', offset: 0 }, 'ch', 't')).toStrictEqual({ do: 'drop' });
});

test('put back keeps an upload that YouTube has whole, as uploaded and held back by the gate', () => {
  const p = putBackPlan(half(), { state: 'finished', id: 'yt1' }, 'ch', 't2');
  expect(p.do).toBe('keep');
  expect(p.record).toStrictEqual({ state: 'uploaded', id: 'yt1', sha256: null, size: 100, fileName: 'a.MOV', channel: 'ch', privacy: 'unlisted', at: 't2' });
  expect(unsafeReasons({ record: p.record, details: { size: 100, original: true, sharedAlbums: [] }, video: { id: 'yt1' }, channelId: 'ch' }).length > 0, 'never deleted on this record').toBeTruthy();
});

test('put back leaves the video as it is when it cannot be told', () => {
  const leave = { do: 'leave' };
  expect(putBackPlan(half(), null, 'ch', 't'), 'YouTube not asked or no answer').toStrictEqual(leave);
  expect(putBackPlan(half(), { state: 'expired' }, 'ch', 't')).toStrictEqual(leave);
  expect(putBackPlan(half(), { state: 'incomplete', offset: 100 }, 'ch', 't'), 'every byte there, not finished').toStrictEqual(leave);
  expect(putBackPlan(half(), { state: 'incomplete' }, 'ch', 't')).toStrictEqual(leave);
  expect(putBackPlan(half(), { state: 'incomplete', offset: 101 }, 'ch', 't')).toStrictEqual(leave);
  expect(putBackPlan(half(), { state: 'finished' }, 'ch', 't'), 'finished with no id').toStrictEqual(leave);
  expect(putBackPlan(half(), { state: 'incomplete', offset: 4 }, 'other', 't'), 'another channel').toStrictEqual(leave);
  expect(putBackPlan(half(), { state: 'incomplete', offset: 4 }, null, 't'), 'not signed in').toStrictEqual(leave);
  expect(putBackPlan({ ...half(), sessionUri: undefined }, { state: 'incomplete', offset: 4 }, 'ch', 't')).toStrictEqual(leave);
  for (const state of ['uploaded', 'uncertain']) expect(putBackPlan({ ...half(), state, id: 'y' }, { state: 'incomplete', offset: 4 }, 'ch', 't'), state).toStrictEqual(leave);
  expect(putBackPlan(null, { state: 'incomplete', offset: 4 }, 'ch', 't')).toStrictEqual(leave);
});

test('once dropped, the video is in Choose again with no record, and Send to Delete can take it', () => {
  const c = { channelId: 'ch', asked: new Set(), statuses: new Map() };
  const v = { key: 'a', size: 100, original: true, record: null };
  const st = rowState(v, c);
  expect(st.s).toBe('lib');
  expect(shownPlace(placeOf(st, []), { queued: false, ticked: false })).toBe('choose');
  // While it was still half sent and waiting, it was in step 2.
  const st2 = rowState({ ...v, record: half() }, c);
  expect(placeOf(st2, [], { queued: true })).toBe('moving');
});

// The rest of the queue, for a video put back after Stop and moved again later.
function world({ records = {}, probe = { state: 'incomplete', offset: 4 } } = {}) {
  const w = { store: new Map(Object.entries(records)), sessions: [], sent: [], probes: 0 };
  w.d = {
    channelId: 'ch', now: () => 't',
    getRecord: async (k) => w.store.get(k) ?? null,
    setRecord: async (k, r) => { w.store.set(k, r); },
    getAuth: async () => 'tok',
    getDetails: async (k) => ({ key: k, fileName: `${k}.MOV`, size: 100, original: true }),
    probe: async () => { w.probes++; return probe; },
    privacyOf: () => 'private',
    startSession: async (x) => { w.sessions.push(x.key); return `new-${w.sessions.length}`; },
    stream: async ({ key, sessionUri, from }) => { w.sent.push({ key, sessionUri, from }); return { video: { id: `id-${key}` }, bytes: 100, sha256: 'b'.repeat(64) }; },
  };
  return w;
}

test('a put-back video moved later starts over in a new session, from the first byte', async () => {
  const w = world(); // no record: it was dropped
  expect(await runQueue(['a'], w.d)).toStrictEqual([{ key: 'a', result: 'uploaded' }]);
  expect(w.sessions).toStrictEqual(['a']);
  expect(w.sent).toStrictEqual([{ key: 'a', sessionUri: 'new-1', from: 0 }]);
  expect(w.store.get('a').privacy, 'who can watch is the new choice at Move').toBe('private');
  expect(w.store.get('a').sha256).toBe('b'.repeat(64));
});

test('after Undo the half-sent record is back, and Continue goes on in its session', async () => {
  const w = world({ records: { a: half() }, probe: { state: 'incomplete', offset: 40 } });
  await runQueue(['a'], w.d);
  expect(w.probes, 'YouTube is asked first').toBe(1);
  expect(w.sessions).toStrictEqual([]);
  expect(w.sent).toStrictEqual([{ key: 'a', sessionUri: 'https://up/u1', from: 40 }]);
});
