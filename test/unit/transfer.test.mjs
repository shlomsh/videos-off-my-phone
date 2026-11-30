// Moving the bytes (lib/transfer.js and lib/sha256.js) over real local http servers: a Google Photos download
// that drops its connection, and a YouTube resumable session that answers with scripted faults.
// An upload scenario runs once (scene()); its tests each check one thing about that run.
import { test, expect, afterEach } from 'vitest';
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { Sha256 } from '../../extension/lib/sha256.js';
import { hashSource, streamToSession, probeSession, FatalError } from '../../extension/lib/transfer.js';

const CH = 512 * 1024; // the chunk size here: two 256 KiB pieces, so YouTube can take half of one
const sha = (b) => createHash('sha256').update(b).digest('hex');

const open = [];
const listen = (h) => new Promise((r) => {
  const s = http.createServer(h).listen(0, '127.0.0.1', () => { open.push(s); r({ s, url: `http://127.0.0.1:${s.address().port}/` }); });
});
afterEach(() => { for (const s of open.splice(0)) { s.closeAllConnections(); s.close(); } });

/**
 * Google Photos' download. `dropAt`: where each connection in turn breaks off. `skew`: a resumed answer starts
 * that many bytes later than asked (and says so). `cut`: every answer ends cleanly there, with no length given.
 */
function source(data, { ranges = false, dropAt = [], type = 'video/quicktime', length = data.length, skew = 0, cut = null } = {}) {
  const drops = [...dropAt];
  return listen((req, res) => {
    const m = ranges && /bytes=(\d+)-/.exec(req.headers.range ?? '');
    const start = m ? Number(m[1]) + (Number(m[1]) ? skew : 0) : 0;
    if (cut !== null) { res.writeHead(200, { 'content-type': type }); res.end(data.subarray(0, cut)); return; }
    res.writeHead(m ? 206 : 200, { 'content-type': type, 'content-length': length - start, ...(m && { 'content-range': `bytes ${start}-${length - 1}/${length}` }) });
    const drop = drops.shift();
    if (drop !== undefined) { res.write(data.subarray(start, drop), () => setTimeout(() => res.destroy(), 20)); return; }
    res.end(data.subarray(start));
  });
}

/**
 * YouTube's resumable session, with a scripted fault per request: 500 or 401, 'half' (takes 256 KiB of the part),
 * 'lostreply' (takes it all, then the connection breaks), 'early' (says finished too soon), 308 (to a status check),
 * 'ahead' (takes the part, then says it holds a chunk more), 'noid' (finished, with no video id).
 * `held`: bytes it holds already from an earlier try. `api.puts`: the range of every request, `api.tokens` its sign-in.
 */
function sink(size, { faults = [], mode308 = 'real', held = null } = {}) {
  const got = held ? [held] : [];
  let have = held?.length ?? 0; let n = 0;
  const api = { tokens: [], puts: [], get data() { return Buffer.concat(got); } };
  const p = listen((req, res) => {
    const body = [];
    api.tokens.push(req.headers.authorization);
    api.puts.push(req.headers['content-range']);
    req.on('data', (c) => body.push(c)).on('end', () => {
      const data = Buffer.concat(body);
      const fault = faults[n++];
      const incomplete = () => {
        const h = have ? { range: `bytes=0-${have - 1}` } : {};
        if (mode308 === 'real') res.writeHead(308, h); else res.writeHead(200, { ...h, 'x-http-status-code-override': '308' });
        res.end();
      };
      const reply = () => (have === size ? (res.writeHead(200, { 'content-type': 'application/json' }), res.end('{"id":"vid123"}')) : incomplete());
      const range = req.headers['content-range'];
      if (range.startsWith('bytes */')) return fault === 500 ? (res.writeHead(500), res.end()) : fault === 308 ? incomplete() : reply();
      const [, a, b] = /bytes (\d+)-(\d+)\//.exec(range).map(Number);
      if (a !== have || b - a + 1 !== data.length) { res.writeHead(400); return res.end('bad range'); }
      if (fault === 500 || fault === 401) { res.writeHead(fault); return res.end(); }
      if (fault === 'half') { got.push(data.subarray(0, 262144)); have += 262144; return incomplete(); }
      got.push(data); have += data.length;
      if (fault === 'lostreply') return req.socket.destroy();
      if (fault === 'early') { res.writeHead(200); return res.end('{"id":"early"}'); }
      if (fault === 'ahead') { res.writeHead(308, { range: `bytes=0-${have + CH - 1}` }); return res.end(); }
      if (fault === 'noid') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{}'); }
      reply();
    });
  });
  return p.then((x) => Object.assign(x, { api }));
}

const opts = (src, dst, size, extra = {}) => ({
  getUrl: async () => src.url, sessionUri: dst?.url, size, chunkSize: CH, retryMs: 1, getAuth: async (f) => (f ? 'fresh' : 'tok'), ...extra,
});
/** The parts sent with bytes in them, not the status checks. */
const sent = (y) => y.api.puts.filter((r) => !r.startsWith('bytes */'));
const settle = (p) => p.then((value) => ({ value }), (error) => ({ error }));
const errorOf = (e) => [e?.constructor, e?.message];
/** Each scenario runs once, the first time a test asks for it. */
const scene = (run) => { let p; return () => (p ??= run()); };

// ---- the hash

for (const n of [0, 1, 55, 56, 57, 63, 64, 65, 119, 120, 1000, 100_003]) {
  test(`sha256 matches Node's for ${n} bytes fed in uneven pieces`, () => {
    const b = randomBytes(n);
    const h = new Sha256();
    for (let i = 0; i < n;) { const k = 1 + (i * 7) % 777; h.update(b.subarray(i, i + k)); i += k; }
    expect(h.hex()).toBe(sha(b));
  });
}

// ---- reading the source

for (const ranges of [false, true]) {
  test(`the source is read whole through two dropped connections (${ranges ? 'with' : 'without'} ranges)`, async () => {
    const d = randomBytes(5 * CH + 12345);
    const s = await source(d, { ranges, dropAt: [350_000, 3 * CH + 5] });
    expect(await hashSource(opts(s, null, d.length))).toStrictEqual({ bytes: d.length, sha256: sha(d) });
  });
}

for (const [why, listed, error] of [
  ['one byte more is listed', 1001, 'Google Photos offers 1000 bytes but lists 1001. This may be an edited or converted copy, so it was not used.'],
  ['one byte less is listed', 999, 'Google Photos offers 1000 bytes but lists 999. This may be an edited or converted copy, so it was not used.'],
]) {
  test(`a source whose size differs from the listing is refused: ${why}`, async () => {
    const s = await source(randomBytes(1000));
    expect(errorOf((await settle(hashSource(opts(s, null, listed)))).error)).toStrictEqual([FatalError, error]);
  });
}

test('the source is read whole when it drops once in each of six chunks: each chunk has its own retries', async () => {
  const piece = 256 * 1024;
  const d = randomBytes(7 * piece);
  const s = await source(d, { ranges: true, dropAt: [1, 2, 3, 4, 5, 6].map((k) => k * piece + 9) });
  expect(await hashSource(opts(s, null, d.length, { chunkSize: piece }))).toStrictEqual({ bytes: d.length, sha256: sha(d) });
});

test('a source that goes on at another byte than the one asked for is refused', async () => {
  const d = randomBytes(2 * CH);
  const s = await source(d, { ranges: true, dropAt: [CH + 9], skew: 1 });
  expect(errorOf((await settle(hashSource(opts(s, null, d.length)))).error)).toStrictEqual([FatalError, 'Download resumed at the wrong position.']);
});

test('a source that always ends early gives up, after its retries, with that error', async () => {
  const s = await source(randomBytes(1000), { cut: 600 });
  expect(errorOf((await settle(hashSource(opts(s, null, 1000)))).error)).toStrictEqual([Error, 'Download ended early']);
});

test('a source that is not a video is refused', async () => {
  const s = await source(randomBytes(1000), { type: 'text/html' });
  expect(errorOf((await settle(hashSource(opts(s, null, 1000)))).error)).toStrictEqual([FatalError, 'Expected a video, got "text/html".']);
});

// ---- sending it to YouTube, through faults

const SIZE = 3 * CH + 777;
// renewed: whether a renewed sign-in was asked for (only after YouTube refused the token).
for (const [name, faults, renewed] of [
  ['clean', [], false],
  ['server errors', [undefined, 500, undefined, undefined, 500], false],
  ['a part partly accepted', [undefined, 'half'], false],
  ['a reply lost mid-file', [undefined, 'lostreply'], false],
  ['the final reply lost', [undefined, undefined, undefined, 'lostreply'], false],
  ['an expired sign-in', [undefined, 401], true],
  ['an error, then a failed status check', [500, 500], false],
]) {
  for (const mode308 of ['real', 'override']) {
    const run = scene(async () => {
      const d = randomBytes(SIZE);
      const s = await source(d, { dropAt: [CH + 9] });
      const y = await sink(d.length, { faults, mode308 });
      return { d, y, ...(await settle(streamToSession(opts(s, y, d.length)))) };
    });
    const when = `${name}, ${mode308 === 'real' ? 'HTTP 308' : '308 as a header'}`;

    test(`upload through ${when}: YouTube holds identical bytes`, async () => {
      const { d, y } = await run();
      expect(sha(y.api.data)).toBe(sha(d));
    });

    test(`upload through ${when}: the result is the video, the size and the hash`, async () => {
      const { d, value } = await run();
      expect(value).toStrictEqual({ video: { id: 'vid123' }, bytes: SIZE, sha256: sha(d) });
    });

    test(`upload through ${when}: a renewed sign-in is asked for: ${renewed}`, async () => {
      const { y } = await run();
      expect(y.api.tokens.includes('Bearer fresh')).toBe(renewed);
    });
  }
}

test('an early "finished" answer is not accepted', async () => {
  const d = randomBytes(SIZE);
  const s = await source(d); const y = await sink(d.length, { faults: ['early'] });
  expect(errorOf((await settle(streamToSession(opts(s, y, d.length)))).error)).toStrictEqual([FatalError, 'YouTube finished before the whole file was sent.']);
});

for (const [why, fault, error] of [
  ['YouTube says it holds more than was sent', 'ahead', `YouTube reports ${2 * CH} bytes, outside the part being sent.`],
  ['YouTube finishes with no video id', 'noid', 'YouTube did not return a video id.'],
]) {
  test(`an upload is refused when ${why}`, async () => {
    const d = randomBytes(CH);
    const s = await source(d); const y = await sink(d.length, { faults: [fault] });
    expect(errorOf((await settle(streamToSession(opts(s, y, d.length)))).error)).toStrictEqual([FatalError, error]);
  });
}

const errors = scene(async () => {
  const d = randomBytes(CH);
  const s = await source(d); const y = await sink(d.length, { faults: Array(40).fill(500) });
  return { y, ...(await settle(streamToSession(opts(s, y, d.length)))) };
});

test('server errors over and over: it gives up with that error', async () => {
  const { error } = await errors();
  expect(errorOf(error)).toStrictEqual([Error, 'YouTube answered HTTP 500']);
});

test('server errors over and over: tried six times, the last five asking first', async () => {
  const { y } = await errors();
  expect(y.api.puts).toStrictEqual([`bytes 0-${CH - 1}/${CH}`, ...Array(5).fill(`bytes */${CH}`)]);
});

const stopped = scene(async () => {
  const d = randomBytes(4 * CH);
  const s = await source(d); const y = await sink(d.length);
  const ac = new AbortController();
  return { y, ...(await settle(streamToSession(opts(s, y, d.length, { signal: ac.signal, onProgress: () => ac.abort() })))) };
});

test('Stop ends the upload as stopped', async () => {
  const { error } = await stopped();
  expect(error.name).toBe('AbortError');
});

test('Stop at the first chunk: nothing after it is sent', async () => {
  const { y } = await stopped();
  expect(sent(y)).toStrictEqual([`bytes 0-${CH - 1}/${4 * CH}`]);
});

// ---- Stop, then Continue

const BIG = 5 * CH + 4321;
const continued = scene(async () => {
  const d = randomBytes(BIG);
  const s = await source(d); const y = await sink(d.length);
  const ac = new AbortController();
  let n = 0;
  await settle(streamToSession(opts(s, y, d.length, { signal: ac.signal, onProgress: () => { if (++n === 2) ac.abort(); } })));
  const heldAtStop = y.api.data.length;
  const probe = await probeSession({ sessionUri: y.url, size: d.length, token: 't' });
  const before = sent(y).length;
  const out = await settle(streamToSession(opts(s, y, d.length, { from: probe.offset })));
  return { d, y, heldAtStop, probe, again: sent(y).slice(before), ...out };
});

test('Stop then Continue: YouTube held the two chunks sent before Stop', async () => {
  const { heldAtStop } = await continued();
  expect(heldAtStop).toBe(2 * CH);
});

test('Stop then Continue: asked first, YouTube says how much it holds', async () => {
  const { probe } = await continued();
  expect(probe).toStrictEqual({ state: 'incomplete', offset: 2 * CH });
});

test('Stop then Continue: sending goes on at the byte YouTube holds, in the same session', async () => {
  const { again } = await continued();
  expect(again).toStrictEqual([`bytes ${2 * CH}-${3 * CH - 1}/${BIG}`, `bytes ${3 * CH}-${4 * CH - 1}/${BIG}`, `bytes ${4 * CH}-${5 * CH - 1}/${BIG}`, `bytes ${5 * CH}-${BIG - 1}/${BIG}`]);
});

test('Stop then Continue: YouTube holds the file exactly once', async () => {
  const { d, y } = await continued();
  expect(sha(y.api.data)).toBe(sha(d));
});

test('Stop then Continue: the result has the hash of the whole file, read again from the start', async () => {
  const { d, value } = await continued();
  expect(value).toStrictEqual({ video: { id: 'vid123' }, bytes: BIG, sha256: sha(d) });
});

for (const ranges of [false, true]) {
  const HELD = CH + 256 * 1024; // inside the second part
  const run = scene(async () => {
    const d = randomBytes(SIZE);
    const s = await source(d, { ranges, dropAt: [2 * CH + 3] }); const y = await sink(d.length, { held: d.subarray(0, HELD) });
    return { d, y, ...(await settle(streamToSession(opts(s, y, d.length, { from: HELD })))) };
  });
  const how = ranges ? 'with' : 'without';

  test(`goes on from a byte inside a part (${how} ranges): sending starts at that byte`, async () => {
    const { y } = await run();
    expect(sent(y)).toStrictEqual([`bytes ${HELD}-${2 * CH - 1}/${SIZE}`, `bytes ${2 * CH}-${3 * CH - 1}/${SIZE}`, `bytes ${3 * CH}-${SIZE - 1}/${SIZE}`]);
  });

  test(`goes on from a byte inside a part (${how} ranges): YouTube holds the file exactly once`, async () => {
    const { d, y } = await run();
    expect(sha(y.api.data)).toBe(sha(d));
  });

  test(`goes on from a byte inside a part (${how} ranges): the hash covers the whole file`, async () => {
    const { d, value } = await run();
    expect(value.sha256).toBe(sha(d));
  });
}

const allThere = scene(async () => {
  const d = randomBytes(SIZE);
  const s = await source(d); const y = await sink(d.length, { held: d, faults: [308] });
  const probe = await probeSession({ sessionUri: y.url, size: d.length, token: 't' });
  return { d, y, probe, ...(await settle(streamToSession(opts(s, y, d.length, { from: probe.offset })))) };
});

test('every byte arrived but YouTube had not finished: asked, it says it holds them all', async () => {
  const { probe } = await allThere();
  expect(probe).toStrictEqual({ state: 'incomplete', offset: SIZE });
});

test('every byte arrived but YouTube had not finished: it only asks again, and sends nothing', async () => {
  const { y } = await allThere();
  expect(y.api.puts).toStrictEqual([`bytes */${SIZE}`, `bytes */${SIZE}`]);
});

test('every byte arrived but YouTube had not finished: the result is the video and the hash of the whole file', async () => {
  const { d, value } = await allThere();
  expect(value).toStrictEqual({ video: { id: 'vid123' }, bytes: SIZE, sha256: sha(d) });
});

for (const from of [-1, 1001, 0.5, NaN]) {
  test(`going on from a byte outside the file (${from}) is refused, and nothing is sent`, async () => {
    const s = await source(randomBytes(1000)); const y = await sink(1000);
    const { error } = await settle(streamToSession(opts(s, y, 1000, { from })));
    expect({ error: errorOf(error), puts: y.api.puts }).toStrictEqual({ error: [FatalError, `YouTube reports ${from} bytes of 1000.`], puts: [] });
  });
}
