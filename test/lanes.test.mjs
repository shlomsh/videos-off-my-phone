// v56: two at a time in step 2. The queue's rules, with every effect a stand-in (no Google).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runQueue } from '../extension/lib/queue.js';
import { FatalError, StopError } from '../extension/lib/transfer.js';
import { movingSub, halfNote, videoLeft, LANES, STOPPED } from '../extension/ui/text.js';
import { stopTally } from '../extension/ui/rows.js';

const SHA = 'b'.repeat(64);
const tick = () => new Promise((r) => setImmediate(r));
/** Lets the lanes run until `cond` holds (or fails the test). */
async function until(cond, what = 'the lanes to get there') {
  for (let i = 0; i < 200; i++) { if (cond()) return; await tick(); }
  assert.fail(`timed out waiting for ${what}`);
}

/**
 * A world where each upload waits until the test ends it: w.open.get(key).ok() or .fail(error).
 * The stand-in stream honours the signal it is given, as streamToSession does.
 */
function world({ sizes, records = {}, offsets = {} }) {
  const w = { store: new Map(Object.entries(records)), sessions: [], streams: [], started: [], states: [], open: new Map(), now: 0, max: 0, auth: 0 };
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
      assert.equal(w.store.get(key)?.state, 'sending', 'recorded before any byte is sent');
      w.streams.push({ key, sessionUri, from });
      w.now += 1; w.max = Math.max(w.max, w.now);
      let over = false;
      const end = (f) => { if (over) return; over = true; w.now -= 1; w.open.delete(key); f(); };
      if (signal?.aborted) { end(() => reject(signal.reason)); return; }
      signal?.addEventListener('abort', () => end(() => reject(signal.reason)), { once: true });
      w.open.set(key, {
        ok: () => end(() => resolve({ video: { id: `id-${key}` }, bytes: sizes[key], sha256: SHA })),
        fail: (e = new FatalError('lost')) => end(() => reject(e)),
      });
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
  await until(() => w.open.size === 2);
  assert.deepEqual(w.sending(), ['a', 'b'], 'the biggest and the smallest first');
  w.open.get('b').ok(); // the small lane takes the next smallest
  await until(() => w.open.has('e'));
  assert.deepEqual(w.sending(), ['a', 'e']);
  w.open.get('a').ok(); // the big lane takes the next biggest
  await until(() => w.open.has('d'));
  assert.deepEqual(w.sending(), ['d', 'e']);
  w.open.get('e').ok();
  await until(() => w.open.has('c'));
  assert.deepEqual(w.sending(), ['c', 'd']);
  w.open.get('c').ok(); w.open.get('d').ok();
  const done = await run;
  assert.deepEqual(w.started.map(([k]) => k), ['a', 'b', 'e', 'd', 'c']);
  assert.deepEqual(done.map((x) => x.result), ['uploaded', 'uploaded', 'uploaded', 'uploaded', 'uploaded']);
  assert.equal(w.auth, 5, 'a fresh sign-in check for each video');
});

test('never more than two in flight, and one lane when one is left', async () => {
  const sizes = Object.fromEntries('abcdefgh'.split('').map((k, i) => [k, (i + 1) * 10]));
  const w = world({ sizes });
  const run = runQueue(Object.keys(sizes), w.d, w.opts());
  // End them in an uneven order, always the oldest open one first.
  while (w.started.length < 8 || w.open.size) {
    await until(() => w.open.size > 0, 'an open upload');
    assert.ok(w.open.size <= 2, `at most two at once: ${w.sending()}`);
    if (w.started.length < 8) assert.equal(w.open.size, 2, 'two while two or more wait');
    w.open.values().next().value.ok();
    await tick(); await tick();
  }
  await run;
  assert.equal(w.max, 2);
  // Only one video: only one lane does anything.
  const one = world({ sizes: { x: 10 } });
  const r1 = runQueue(['x'], one.d, one.opts());
  await until(() => one.open.size === 1);
  await tick(); await tick();
  assert.deepEqual([one.sending(), one.started.length], [['x'], 1]);
  one.open.get('x').ok();
  assert.deepEqual(await r1, [{ key: 'x', result: 'uploaded' }]);
  // Three: when one is left, it goes alone.
  const three = world({ sizes: { p: 30, q: 20, r: 10 } });
  const r3 = runQueue(['p', 'q', 'r'], three.d, three.opts());
  await until(() => three.open.size === 2);
  three.open.get('r').ok();
  await until(() => three.open.has('q'));
  three.open.get('p').ok();
  await tick(); await tick(); await tick();
  assert.deepEqual(three.sending(), ['q'], 'nothing is left for the other lane');
  three.open.get('q').ok();
  await r3;
  assert.equal(three.max, 2);
});

test('failures in a row are counted across both lanes, in the order they end; one that arrives resets it', async () => {
  const sizes = { a: 6, b: 5, c: 4, d: 3, e: 2, f: 1 };
  // fail, arrive, fail, fail: only 2 in a row, so it goes on; then a third in a row stops both.
  const w = world({ sizes });
  const run = runQueue(Object.keys(sizes), w.d, w.opts());
  await until(() => w.open.size === 2);
  w.open.get('a').fail(); // 1
  await until(() => w.open.has('b'));
  w.open.get('f').ok(); // arrived: 0
  await until(() => w.open.has('e'));
  w.open.get('b').fail(); // 1
  await until(() => w.open.has('c'));
  w.open.get('e').fail(); // 2
  await until(() => w.open.has('d'));
  assert.deepEqual(w.sending(), ['c', 'd'], 'it went on after two in a row');
  w.open.get('c').fail(); // 3: both stop
  await assert.rejects(run, (e) => e instanceof StopError && /Three videos in a row/.test(e.message));
  assert.deepEqual(failedKeys(w), ['a', 'b', 'e', 'c'], 'd, stopped with it, did not fail');
  assert.equal(w.store.get('d').state, 'sending', 'd stays half sent and goes on later in its own session');
  assert.equal(w.open.size, 0, 'nothing is still being sent');
  // The one started after a failure in a lane is started in its place.
  assert.deepEqual(w.started, [['a', null], ['f', null], ['b', 'a'], ['e', null], ['c', 'b'], ['d', 'e']]);

  // fail, fail (both lanes), arrive, fail, fail: never three in a row, so all are tried.
  const v = world({ sizes });
  const run2 = runQueue(Object.keys(sizes), v.d, v.opts());
  await until(() => v.open.size === 2);
  v.open.get('a').fail(); v.open.get('f').fail(); // 2
  await until(() => v.open.has('b') && v.open.has('e'));
  v.open.get('e').ok(); // 0
  await until(() => v.open.has('d'));
  v.open.get('b').fail(); // 1
  await until(() => v.open.has('c'));
  v.open.get('d').fail(); // 2
  await tick(); await tick();
  v.open.get('c').ok();
  const done = await run2;
  assert.deepEqual(done.map((x) => x.result).sort(), ['failed', 'failed', 'failed', 'failed', 'uploaded', 'uploaded']);
});

test('a StopError in one lane stops both; the other stays half sent', async () => {
  const sizes = { a: 5, b: 4, c: 3, d: 2, e: 1 };
  const w = world({ sizes });
  const run = runQueue(Object.keys(sizes), w.d, w.opts());
  await until(() => w.open.size === 2);
  w.open.get('e').fail(new StopError('quota'));
  await assert.rejects(run, /quota/);
  assert.deepEqual(failedKeys(w), ['e']);
  assert.equal(w.store.get('a').state, 'sending');
  assert.deepEqual(w.streams.map((x) => x.key), ['a', 'e'], 'nothing else started');
  assert.deepEqual(w.sessions, ['a', 'e']);
});

test('Stop (the signal) stops both; neither is a failure, both stay half sent', async () => {
  const sizes = { a: 5, b: 4, c: 3 };
  const w = world({ sizes });
  const ac = new AbortController();
  const run = runQueue(Object.keys(sizes), w.d, w.opts({ signal: ac.signal }));
  await until(() => w.open.size === 2);
  ac.abort();
  await assert.rejects(run);
  assert.deepEqual(failedKeys(w), []);
  assert.deepEqual([w.store.get('a').state, w.store.get('c').state, w.store.get('b')], ['sending', 'sending', undefined]);
  assert.equal(w.open.size, 0);
});

test('a lane stopped while it prepares starts no session', async () => {
  const sizes = { a: 5, b: 1 };
  const w = world({ sizes });
  const ac = new AbortController();
  // b's details take a while; Stop comes before its session would start.
  const details = w.d.getDetails;
  w.d.getDetails = async (k) => { if (k === 'b') { ac.abort(); await tick(); } return details(k); };
  await assert.rejects(runQueue(['a', 'b'], w.d, w.opts({ signal: ac.signal })));
  assert.ok(!w.sessions.includes('b'), `no session for b: ${w.sessions}`);
  assert.equal(w.store.get('b'), undefined);
});

test('Continue after Stop: both half-sent ones go on in their own sessions, never a second copy', async () => {
  const sizes = { a: 600, b: 300, f: 100 };
  const half = (k, uri) => ({ state: 'sending', sessionUri: uri, size: sizes[k], fileName: `${k}.MOV`, channel: 'ch', privacy: 'unlisted', at: 's' });
  const w = world({ sizes, records: { a: half('a', 'old-a'), f: half('f', 'old-f') }, offsets: { 'old-a': 256, 'old-f': 64 } });
  const run = runQueue(['a', 'b', 'f'], w.d, w.opts());
  await until(() => w.open.size === 2);
  assert.deepEqual(w.sending(), ['a', 'f'], 'the two half-sent ones go first: the biggest and the smallest');
  assert.deepEqual(w.streams, [{ key: 'a', sessionUri: 'old-a', from: 256 }, { key: 'f', sessionUri: 'old-f', from: 64 }]);
  assert.deepEqual(w.sessions, [], 'no new session for either');
  w.open.get('f').ok(); w.open.get('a').ok();
  await until(() => w.open.has('b'));
  w.open.get('b').ok();
  await run;
  assert.deepEqual(w.sessions, ['b'], 'only the one never started gets a session');
  for (const k of ['a', 'b', 'f']) assert.equal(w.store.get(k).state, 'uploaded', k);
  assert.equal(w.store.get('a').privacy, 'unlisted', 'what the first try was given');
});

test('no key is uploaded twice, whatever the order they end in', async () => {
  const keys = 'abcdefghijkl'.split('');
  const sizes = Object.fromEntries(keys.map((k, i) => [k, ((i * 7) % 12) + 1]));
  for (const pattern of [[0], [1], [0, 1, 1], [1, 0, 0, 1]]) {
    const w = world({ sizes });
    const run = runQueue([...keys, 'a', 'c', 'a'], w.d, w.opts()); // given twice: still once
    let i = 0;
    while (w.started.length < keys.length || w.open.size) {
      await until(() => w.open.size > 0, 'an open upload');
      const open = [...w.open.values()];
      open[Math.min(open.length - 1, pattern[i++ % pattern.length])].ok();
      await tick(); await tick();
    }
    await run;
    const sent = w.streams.map((x) => x.key);
    assert.deepEqual([...sent].sort(), keys, `each once: ${sent}`);
    assert.deepEqual([...w.sessions].sort(), keys, 'one session each');
    assert.ok(w.max <= 2);
  }
  // Already on YouTube, or not known: never sent.
  const w = world({ sizes: { a: 2, b: 1 }, records: { a: { state: 'uploaded', id: 'x' }, b: { state: 'uncertain' } } });
  assert.deepEqual((await runQueue(['a', 'b'], w.d, w.opts())).map((x) => x.result).sort(), ['skipped', 'uncertain']);
  assert.deepEqual(w.streams, []);
});

test('the words of two at a time (E55, E56, E57)', () => {
  assert.equal(movingSub({ left: 4, up: 2, total: 6, time: 'About 3 minutes left.' }), '2 at a time. 2 of 6 are on YouTube. About 3 minutes left.');
  assert.equal(movingSub({ left: 3, up: 2, total: 6, fails: 1, time: 'About 3 minutes left.' }), '2 at a time. 2 of 6 are on YouTube. 1 did not arrive. About 3 minutes left.');
  assert.equal(movingSub({ left: 2, up: 1, total: 6, fails: 2 }), '2 at a time. 1 of 6 is on YouTube. 2 did not arrive.');
  assert.equal(movingSub({ left: 1, up: 5, total: 6, time: 'A few seconds left.' }), '5 of 6 are on YouTube. A few seconds left.', 'one left: one at a time');
  for (const left of [0, 1, 2, 5]) assert.ok(!/faster/i.test(movingSub({ left, up: 0, total: 6, fails: 1, time: 'About 1 minute left.' })));
  assert.deepEqual(LANES, { others: 'The others carry on', placed: 'Started in its place' });
  assert.equal(STOPPED.tile, 'Half sent');
  assert.equal(STOPPED.tileSub, 'Carries on where it stopped');
  assert.equal(halfNote(2), 'The 2 half-sent ones carry on where they stopped.');
  assert.equal(halfNote(1), STOPPED.note, "one: v53's words");
  assert.equal(halfNote(0), '');
  // Each tile's own time left, from its own speed.
  const now = 100_000;
  assert.equal(videoLeft({ size: 1e9, part: 0.5, first: { at: now - 60_000, part: 0.25 }, now }), 'About 2 min left');
  assert.equal(videoLeft({ size: 1e9, part: 0.99, first: { at: now - 60_000, part: 0.5 }, now }), 'Less than a minute left');
  assert.equal(videoLeft({ size: 1e9, part: 0.5, first: { at: now - 1000, part: 0.25 }, now }), '', 'not known in the first seconds');
  assert.equal(videoLeft({ size: 1e9, part: 0.5, first: undefined, now }), '');
});

test('the stopped page counts both half-sent ones', () => {
  const of = new Map([['a', { size: 400, half: true }], ['b', { size: 100, up: true }], ['c', { size: 100, half: true }], ['d', { size: 400 }]]);
  assert.deepEqual(stopTally([...of.keys()], (k) => of.get(k), [{ key: 'a', bytes: 200 }, { key: 'c', bytes: 50 }]), { up: 1, total: 4, pct: 35 }); // (200 + 100 + 50) of 1000
  assert.equal(stopTally([...of.keys()], (k) => of.get(k), { key: 'a', bytes: 200 }).pct, 30, 'one part alone, as in v53');
  assert.equal(stopTally([...of.keys()], (k) => of.get(k), null).pct, 10);
});
