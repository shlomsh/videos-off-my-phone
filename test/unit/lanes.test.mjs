// v56: two at a time in step 2. The queue's rules, with every effect a stand-in (no Google).
import { test, expect } from 'vitest';
import { runQueue } from '../../extension/lib/queue.js';
import { FatalError, StopError } from '../../extension/lib/transfer.js';
import { movingSub, halfNote, videoLeft, LANES, STOPPED } from '../../extension/ui/text.js';
import { stopTally } from '../../extension/ui/rows.js';

const SHA = 'b'.repeat(64);
const tick = () => new Promise((r) => setImmediate(r));
/** Resolves once `cond` holds, checked each time an upload in world `w` opens or ends. */
function until(w, cond) {
  if (cond()) return Promise.resolve();
  const { promise, resolve } = Promise.withResolvers();
  w.waiters.add({ cond, resolve });
  return promise;
}

/**
 * A world where each upload waits until the test ends it: w.open.get(key).ok() or .fail(error).
 * The stand-in stream honours the signal it is given, as streamToSession does.
 */
function world({ sizes, records = {}, offsets = {} }) {
  const w = { store: new Map(Object.entries(records)), sessions: [], streams: [], started: [], states: [], open: new Map(), now: 0, max: 0, auth: 0, waiters: new Set() };
  const changed = () => { for (const x of [...w.waiters]) if (x.cond()) { w.waiters.delete(x); x.resolve(); } };
  w.d = {
    channelId: 'ch', now: () => 't',
    sizeOf: (k) => sizes[k],
    getRecord: async (k) => w.store.get(k) ?? null,
    setRecord: async (k, r) => { w.store.set(k, r); },
    getAuth: async () => { w.auth++; return 'tok'; },
    getDetails: async (k) => ({ key: k, fileName: `${k}.MOV`, size: sizes[k], original: true }),
    probe: async (r) => ({ state: 'incomplete', offset: offsets[r.sessionUri] ?? 0 }),
    privacyOf: () => 'private',
    startSession: async (x) => { w.sessions.push(x.key); return `new-${x.key}-${w.sessions.length}`; },
    stream: ({ key, sessionUri, from, signal }) => new Promise((resolve, reject) => {
      expect(w.store.get(key)?.state, 'recorded before any byte is sent').toBe('sending');
      w.streams.push({ key, sessionUri, from });
      w.now += 1; w.max = Math.max(w.max, w.now);
      let over = false;
      const end = (f) => { if (over) return; over = true; w.now -= 1; w.open.delete(key); f(); changed(); };
      if (signal?.aborted) { end(() => reject(signal.reason)); return; }
      signal?.addEventListener('abort', () => end(() => reject(signal.reason)), { once: true });
      w.open.set(key, {
        ok: () => end(() => resolve({ video: { id: `id-${key}` }, bytes: sizes[key], sha256: SHA })),
        fail: (e = new FatalError('lost')) => end(() => reject(e)),
      });
      changed();
    }),
  };
  w.opts = (o = {}) => ({ onState: (k, t) => w.states.push([k, t]), onStart: (k, i) => w.started.push([k, i.inPlaceOf]), ...o });
  w.sending = () => [...w.open.keys()].sort();
  return w;
}
const failedKeys = (w) => w.states.filter(([, t]) => t.startsWith('Failed: ')).map(([k]) => k);

test('one lane takes the biggest, the other the smallest; each refills from its own end', async () => {
  const sizes = { a: 500, b: 100, c: 300, d: 400, e: 200 };
  const w = world({ sizes });
  const run = runQueue(['c', 'a', 'e', 'b', 'd'], w.d, w.opts()); // the order given does not matter
  await until(w, () => w.open.size === 2);
  expect(w.sending(), 'the biggest and the smallest first').toStrictEqual(['a', 'b']);
  w.open.get('b').ok(); // the small lane takes the next smallest
  await until(w, () => w.open.has('e'));
  expect(w.sending()).toStrictEqual(['a', 'e']);
  w.open.get('a').ok(); // the big lane takes the next biggest
  await until(w, () => w.open.has('d'));
  expect(w.sending()).toStrictEqual(['d', 'e']);
  w.open.get('e').ok();
  await until(w, () => w.open.has('c'));
  expect(w.sending()).toStrictEqual(['c', 'd']);
  w.open.get('c').ok(); w.open.get('d').ok();
  const done = await run;
  expect(w.started.map(([k]) => k)).toStrictEqual(['a', 'b', 'e', 'd', 'c']);
  expect(done.map((x) => x.result)).toStrictEqual(['uploaded', 'uploaded', 'uploaded', 'uploaded', 'uploaded']);
  expect(w.auth, 'a fresh sign-in check for each video').toBe(5);
});

test('never more than two in flight, and one lane when one is left', async () => {
  const sizes = Object.fromEntries('abcdefgh'.split('').map((k, i) => [k, (i + 1) * 10]));
  const w = world({ sizes });
  const run = runQueue(Object.keys(sizes), w.d, w.opts());
  // End them in an uneven order, always the oldest open one first.
  const seen = []; // how many were open each time one ended, and whether others still waited
  while (w.started.length < 8 || w.open.size) {
    await until(w, () => w.open.size > 0);
    seen.push({ waiting: w.started.length < 8, open: w.open.size });
    w.open.values().next().value.ok();
    await tick(); await tick();
  }
  expect(seen.filter((x) => x.open > 2), 'at most two at once').toStrictEqual([]);
  expect(seen.filter((x) => x.waiting && x.open !== 2), 'two while two or more wait').toStrictEqual([]);
  expect(seen.filter((x) => x.waiting).length, 'the queue was watched while some waited').toBeGreaterThan(0);
  await run;
  expect(w.max).toBe(2);
  // Only one video: only one lane does anything.
  const one = world({ sizes: { x: 10 } });
  const r1 = runQueue(['x'], one.d, one.opts());
  await until(one, () => one.open.size === 1);
  await tick(); await tick();
  expect([one.sending(), one.started.length]).toStrictEqual([['x'], 1]);
  one.open.get('x').ok();
  expect(await r1).toStrictEqual([{ key: 'x', result: 'uploaded' }]);
  // Three: when one is left, it goes alone.
  const three = world({ sizes: { p: 30, q: 20, r: 10 } });
  const r3 = runQueue(['p', 'q', 'r'], three.d, three.opts());
  await until(three, () => three.open.size === 2);
  three.open.get('r').ok();
  await until(three, () => three.open.has('q'));
  three.open.get('p').ok();
  await tick(); await tick(); await tick();
  expect(three.sending(), 'nothing is left for the other lane').toStrictEqual(['q']);
  three.open.get('q').ok();
  await r3;
  expect(three.max).toBe(2);
});

test('failures in a row are counted across both lanes, in the order they end; one that arrives resets it', async () => {
  const sizes = { a: 6, b: 5, c: 4, d: 3, e: 2, f: 1 };
  // fail, arrive, fail, fail: only 2 in a row, so it goes on; then a third in a row stops both.
  const w = world({ sizes });
  const run = runQueue(Object.keys(sizes), w.d, w.opts());
  await until(w, () => w.open.size === 2);
  w.open.get('a').fail(); // 1
  await until(w, () => w.open.has('b'));
  w.open.get('f').ok(); // arrived: 0
  await until(w, () => w.open.has('e'));
  w.open.get('b').fail(); // 1
  await until(w, () => w.open.has('c'));
  w.open.get('e').fail(); // 2
  await until(w, () => w.open.has('d'));
  expect(w.sending(), 'it went on after two in a row').toStrictEqual(['c', 'd']);
  w.open.get('c').fail(); // 3: both stop
  await expect(await run.then(() => null, (e) => e)).toSatisfy((e) => e instanceof StopError && /Three videos in a row/.test(e.message));
  expect(failedKeys(w), 'd, stopped with it, did not fail').toStrictEqual(['a', 'b', 'e', 'c']);
  expect(w.store.get('d').state, 'd stays half sent and goes on later in its own session').toBe('sending');
  expect(w.open.size, 'nothing is still being sent').toBe(0);
  // The one started after a failure in a lane is started in its place.
  expect(w.started).toStrictEqual([['a', null], ['f', null], ['b', 'a'], ['e', null], ['c', 'b'], ['d', 'e']]);

  // fail, fail (both lanes), arrive, fail, fail: never three in a row, so all are tried.
  const v = world({ sizes });
  const run2 = runQueue(Object.keys(sizes), v.d, v.opts());
  await until(v, () => v.open.size === 2);
  v.open.get('a').fail(); v.open.get('f').fail(); // 2
  await until(v, () => v.open.has('b') && v.open.has('e'));
  v.open.get('e').ok(); // 0
  await until(v, () => v.open.has('d'));
  v.open.get('b').fail(); // 1
  await until(v, () => v.open.has('c'));
  v.open.get('d').fail(); // 2
  await tick(); await tick();
  v.open.get('c').ok();
  const done = await run2;
  expect(done.map((x) => x.result).sort()).toStrictEqual(['failed', 'failed', 'failed', 'failed', 'uploaded', 'uploaded']);
});

test('a StopError in one lane stops both; the other stays half sent', async () => {
  const sizes = { a: 5, b: 4, c: 3, d: 2, e: 1 };
  const w = world({ sizes });
  const run = runQueue(Object.keys(sizes), w.d, w.opts());
  await until(w, () => w.open.size === 2);
  w.open.get('e').fail(new StopError('quota'));
  await expect(run).rejects.toThrow(/quota/);
  expect(failedKeys(w), 'review 0.16.0 item 2: the one the limit came from waits, it did not fail').toStrictEqual([]);
  expect(w.states.some(([k, t]) => k === 'e' && t === 'Stopped'), 'it is said to be stopped').toBeTruthy();
  expect(w.store.get('a').state).toBe('sending');
  expect(w.streams.map((x) => x.key), 'nothing else started').toStrictEqual(['a', 'e']);
  expect(w.sessions).toStrictEqual(['a', 'e']);
});

test('Stop (the signal) stops both; neither is a failure, both stay half sent', async () => {
  const sizes = { a: 5, b: 4, c: 3 };
  const w = world({ sizes });
  const ac = new AbortController();
  const run = runQueue(Object.keys(sizes), w.d, w.opts({ signal: ac.signal }));
  await until(w, () => w.open.size === 2);
  ac.abort();
  await expect(run).rejects.toThrow();
  expect(failedKeys(w)).toStrictEqual([]);
  expect([w.store.get('a').state, w.store.get('c').state, w.store.get('b')]).toStrictEqual(['sending', 'sending', undefined]);
  expect(w.open.size).toBe(0);
});

test('a lane stopped while it prepares starts no session', async () => {
  const sizes = { a: 5, b: 1 };
  const w = world({ sizes });
  const ac = new AbortController();
  // b's details take a while; Stop comes before its session would start.
  const details = w.d.getDetails;
  w.d.getDetails = async (k) => { if (k === 'b') { ac.abort(); await tick(); } return details(k); };
  await expect(runQueue(['a', 'b'], w.d, w.opts({ signal: ac.signal }))).rejects.toThrow();
  expect(!w.sessions.includes('b'), `no session for b: ${w.sessions}`).toBeTruthy();
  expect(w.store.get('b')).toBe(undefined);
});

test('Continue after Stop: both half-sent ones go on in their own sessions, never a second copy', async () => {
  const sizes = { a: 600, b: 300, f: 100 };
  const half = (k, uri) => ({ state: 'sending', sessionUri: uri, size: sizes[k], fileName: `${k}.MOV`, channel: 'ch', privacy: 'unlisted', at: 's' });
  const w = world({ sizes, records: { a: half('a', 'old-a'), f: half('f', 'old-f') }, offsets: { 'old-a': 256, 'old-f': 64 } });
  const run = runQueue(['a', 'b', 'f'], w.d, w.opts());
  await until(w, () => w.open.size === 2);
  expect(w.sending(), 'the two half-sent ones go first: the biggest and the smallest').toStrictEqual(['a', 'f']);
  expect(w.streams).toStrictEqual([{ key: 'a', sessionUri: 'old-a', from: 256 }, { key: 'f', sessionUri: 'old-f', from: 64 }]);
  expect(w.sessions, 'no new session for either').toStrictEqual([]);
  w.open.get('f').ok(); w.open.get('a').ok();
  await until(w, () => w.open.has('b'));
  w.open.get('b').ok();
  await run;
  expect(w.sessions, 'only the one never started gets a session').toStrictEqual(['b']);
  for (const k of ['a', 'b', 'f']) expect(w.store.get(k).state, k).toBe('uploaded');
  expect(w.store.get('a').privacy, 'what the first try was given').toBe('unlisted');
});

test('no key is uploaded twice, whatever the order they end in', async () => {
  const keys = 'abcdefghijkl'.split('');
  const sizes = Object.fromEntries(keys.map((k, i) => [k, ((i * 7) % 12) + 1]));
  for (const pattern of [[0], [1], [0, 1, 1], [1, 0, 0, 1]]) {
    const w = world({ sizes });
    const run = runQueue([...keys, 'a', 'c', 'a'], w.d, w.opts()); // given twice: still once
    let i = 0;
    while (w.started.length < keys.length || w.open.size) {
      await until(w, () => w.open.size > 0);
      const open = [...w.open.values()];
      open[Math.min(open.length - 1, pattern[i++ % pattern.length])].ok();
      await tick(); await tick();
    }
    await run;
    const sent = w.streams.map((x) => x.key);
    expect([...sent].sort(), `each once: ${sent}`).toStrictEqual(keys);
    expect([...w.sessions].sort(), 'one session each').toStrictEqual(keys);
    expect(w.max <= 2).toBeTruthy();
  }
  // Already on YouTube, or not known: never sent.
  const w = world({ sizes: { a: 2, b: 1 }, records: { a: { state: 'uploaded', id: 'x' }, b: { state: 'uncertain' } } });
  expect((await runQueue(['a', 'b'], w.d, w.opts())).map((x) => x.result).sort()).toStrictEqual(['skipped', 'uncertain']);
  expect(w.streams).toStrictEqual([]);
});

test('the words of two at a time (E55, E56, E57)', () => {
  expect(movingSub({ left: 4, up: 2, total: 6, time: 'About 3 minutes left.' })).toBe('2 at a time. 2 of 6 are on YouTube. About 3 minutes left.');
  expect(movingSub({ left: 3, up: 2, total: 6, fails: 1, time: 'About 3 minutes left.' })).toBe('2 at a time. 2 of 6 are on YouTube. 1 did not arrive. About 3 minutes left.');
  expect(movingSub({ left: 2, up: 1, total: 6, fails: 2 })).toBe('2 at a time. 1 of 6 is on YouTube. 2 did not arrive.');
  expect(movingSub({ left: 1, up: 5, total: 6, time: 'A few seconds left.' }), 'one left: one at a time').toBe('5 of 6 are on YouTube. A few seconds left.');
  for (const left of [0, 1, 2, 5]) expect(!/faster/i.test(movingSub({ left, up: 0, total: 6, fails: 1, time: 'About 1 minute left.' }))).toBeTruthy();
  expect(LANES).toStrictEqual({ others: 'The others carry on', placed: 'Started in its place' });
  expect(STOPPED.tile).toBe('Half sent');
  expect(STOPPED.tileSub).toBe('Carries on where it stopped');
  expect(halfNote(2)).toBe('The 2 half-sent ones carry on where they stopped.');
  expect(halfNote(1), "one: v53's words").toBe(STOPPED.note);
  expect(halfNote(0)).toBe('');
  // Each tile's own time left, from its own speed.
  const now = 100_000;
  expect(videoLeft({ size: 1e9, part: 0.5, first: { at: now - 60_000, part: 0.25 }, now })).toBe('About 2 min left');
  expect(videoLeft({ size: 1e9, part: 0.99, first: { at: now - 60_000, part: 0.5 }, now })).toBe('Less than a minute left');
  expect(videoLeft({ size: 1e9, part: 0.5, first: { at: now - 1000, part: 0.25 }, now }), 'not known in the first seconds').toBe('');
  expect(videoLeft({ size: 1e9, part: 0.5, first: undefined, now })).toBe('');
});

test('the stopped page counts both half-sent ones', () => {
  const of = new Map([['a', { size: 400, half: true }], ['b', { size: 100, up: true }], ['c', { size: 100, half: true }], ['d', { size: 400 }]]);
  expect(stopTally([...of.keys()], (k) => of.get(k), [{ key: 'a', bytes: 200 }, { key: 'c', bytes: 50 }])).toStrictEqual({ up: 1, total: 4, pct: 35 }); // (200 + 100 + 50) of 1000
  expect(stopTally([...of.keys()], (k) => of.get(k), { key: 'a', bytes: 200 }).pct, 'one part alone, as in v53').toBe(30);
  expect(stopTally([...of.keys()], (k) => of.get(k), null).pct).toBe(10);
});
