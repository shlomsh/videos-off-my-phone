// Reading one chunk ahead while the current one is sent (lib/transfer.js streamToSession), with a hand-built
// download and YouTube session behind one fetch that take time on fake timers. The timing of reads against
// sends is the subject, so the fetch is built here; no network, no browser, no real waiting.
// Each scenario runs once (scene()); its tests each check one thing about that run.
import { test, expect, vi, beforeAll, afterAll } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { streamToSession, FatalError } from '../../extension/lib/transfer.js';

const MIB = 1024 * 1024;
const PIECE = 256 * 1024; // what one read() of the download hands over
const sha = (b) => createHash('sha256').update(b).digest('hex');
const headers = (h) => ({ get: (k) => (h[k.toLowerCase()] ?? null) === null ? null : String(h[k.toLowerCase()]) });

/**
 * A Google Photos download and a YouTube session behind one fetchFn.
 * readMs / sendMs: milliseconds per MiB. Both honour the fetch signal like real fetch.
 * downloads: what each download request does ({ dropAt }, { status }, { type }), in order.
 * putFaults: an HTTP status to answer instead, per PUT, in order. held: bytes YouTube holds already.
 */
function world(data, { readMs = 0, sendMs = 0, ranges = true, downloads = [], putFaults = [], held = 0 } = {}) {
  const size = data.length;
  const live = { fetches: 0, readers: 0, puts: 0, timers: new Set() };
  const calls = [];
  // asked: how far the download had been asked to read; askedAtPutEnd: that, each time a chunk reached YouTube.
  const stats = { pulled: 0, asked: 0, maxAhead: 0, askedAtPutEnd: [], bodies: [] };
  const got = [data.subarray(0, held)];
  let have = held;
  let gets = 0; let puts = 0;

  const wait = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const t = setTimeout(() => { live.timers.delete(t); signal?.removeEventListener('abort', stop); resolve(); }, ms);
    const stop = () => { clearTimeout(t); live.timers.delete(t); reject(signal.reason); };
    live.timers.add(t);
    signal?.addEventListener('abort', stop, { once: true });
  });

  async function download(init) {
    const script = downloads[gets++] ?? {};
    calls.push({ kind: 'get', range: init.headers.Range });
    live.fetches++;
    try { await wait(1, init.signal); } finally { live.fetches--; }
    if (script.status) return { status: script.status, headers: headers({}) };
    const m = ranges && /bytes=(\d+)-/.exec(init.headers.Range);
    const start = m ? Number(m[1]) : 0;
    const stopAt = script.dropAt ?? size;
    let pos = start;
    let open = false;
    const close = () => { if (open) { open = false; live.readers--; } };
    const reader = {
      async read() {
        if (!open || pos >= size) { close(); return { done: true, value: undefined }; }
        if (pos >= stopAt) { close(); throw new TypeError('network error'); }
        const n = Math.min(PIECE, size - pos, stopAt - pos);
        stats.asked = Math.max(stats.asked, pos + n);
        try { await wait((readMs * n) / MIB, init.signal); } catch (e) { close(); throw e; }
        const value = new Uint8Array(data.subarray(pos, pos + n));
        pos += n;
        stats.pulled = Math.max(stats.pulled, pos);
        stats.maxAhead = Math.max(stats.maxAhead, stats.pulled - have);
        return { done: false, value };
      },
      async cancel() { close(); },
    };
    return {
      status: m ? 206 : 200,
      headers: headers({ 'content-type': script.type ?? 'video/mp4', 'content-length': size - start, ...(m && { 'content-range': `bytes ${start}-${size - 1}/${size}` }) }),
      body: { getReader: () => { open = true; live.readers++; return reader; } },
    };
  }

  const reply = () => (have === size
    ? { status: 200, ok: true, headers: headers({}), json: async () => ({ id: 'vid' }), text: async () => '' }
    : { status: 308, ok: false, headers: headers(have ? { range: `bytes=0-${have - 1}` } : {}), text: async () => '' });

  async function put(init) {
    const range = init.headers['Content-Range'];
    const fault = putFaults[puts++];
    calls.push({ kind: 'put', range });
    live.puts++;
    try {
      await wait(1 + (sendMs * (init.body?.length ?? 0)) / MIB, init.signal);
      if (fault) return { status: fault, ok: false, headers: headers({}), text: async () => '' };
      if (range.startsWith('bytes */')) return reply();
      const [, a, b] = /bytes (\d+)-(\d+)\//.exec(range).map(Number);
      if (a !== have || b - a + 1 !== init.body.length) return { status: 400, ok: false, headers: headers({}), text: async () => 'bad range' };
      // Copied only now, after the delay: a chunk changed while it was being sent would show.
      got.push(Buffer.from(init.body));
      stats.bodies.push({ a, length: init.body.length });
      have += init.body.length;
      stats.askedAtPutEnd.push(stats.asked);
      return reply();
    } finally { live.puts--; }
  }

  const fetchFn = (url, init) => (init.method === 'PUT' ? put(init) : download(init));
  const running = () => ({ fetches: live.fetches, readers: live.readers, puts: live.puts, timers: live.timers.size });
  const kinds = (kind) => calls.filter((c) => c.kind === kind);
  return { fetchFn, live, stats, running, kinds, calls, get data() { return Buffer.concat(got); }, get have() { return have; } };
}
const IDLE = { fetches: 0, readers: 0, puts: 0, timers: 0 };

beforeAll(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] }); });
afterAll(() => { vi.useRealTimers(); });

const start = (w, size, extra = {}) => streamToSession({
  sessionUri: 'https://upload.example/session', getUrl: async () => 'https://photos.example/video', getAuth: async () => 'tok',
  size, chunkSize: MIB, retryMs: 1, fetchFn: w.fetchFn, ...extra,
});

/**
 * Runs one upload to its end on the fake clock, with every timer it (or the test) set.
 * Gives what it settled with ({ value } or { error }), and every unhandled rejection seen until Node had reported the last of them.
 */
async function finish(w, size, extra = {}) {
  const stray = [];
  const h = (e) => stray.push(e);
  process.on('unhandledRejection', h);
  try {
    const settled = start(w, size, extra).then((value) => ({ value }), (error) => ({ error }));
    await vi.runAllTimersAsync();
    const out = await settled;
    await new Promise((r) => { setImmediate(r); });
    return { ...out, stray };
  } finally { process.off('unhandledRejection', h); }
}
/** Each scenario runs once, the first time a test asks for it. */
const scene = (run) => { let p; return () => (p ??= run()); };
const errorOf = (e) => [e?.constructor, e?.message];

// ---- reading and sending overlap

const CHUNK = 256 * 1024;
const overlap = {};
for (const [readMs, sendMs] of [[400, 400], [240, 560], [560, 240]]) { // ms per MiB: 100, 60 or 140 ms per chunk
  const name = `read ${readMs * CHUNK / MIB} ms, send ${sendMs * CHUNK / MIB} ms a chunk`;
  overlap[name] = scene(async () => {
    const d = randomBytes(8 * CHUNK);
    const w = world(d, { readMs, sendMs });
    return { w, d, ...(await finish(w, d.length, { chunkSize: CHUNK })) };
  });
}

for (const [name, run] of Object.entries(overlap)) {
  test(`the next chunk is read while the last one is sent (${name})`, async () => {
    const { w } = await run();
    // When each chunk had reached YouTube, the next one was already being read.
    const ahead = w.stats.askedAtPutEnd.slice(0, -1).map((asked, k) => asked > (k + 1) * CHUNK);
    expect(ahead).toStrictEqual([true, true, true, true, true, true, true]);
  });

  test(`never more than two chunks are read and not yet held by YouTube (${name})`, async () => {
    const { w } = await run();
    expect(w.stats.maxAhead).toBeLessThanOrEqual(2 * CHUNK);
  });
}

test('when the file is sent, nothing is left running', async () => {
  const { w } = await overlap['read 100 ms, send 100 ms a chunk']();
  expect(w.running()).toStrictEqual(IDLE);
});

// ---- dropped twice mid-chunk while a chunk is being sent: it reconnects and goes on

const SIZE = 4 * MIB + 777;
const dropped = {};
for (const ranges of [true, false]) {
  dropped[ranges] = scene(async () => {
    const d = randomBytes(SIZE);
    const w = world(d, { readMs: 4, sendMs: 8, ranges, downloads: [{ dropAt: MIB + 3 * PIECE }, { dropAt: 3 * MIB + PIECE }] });
    const progress = [];
    return { w, d, progress, ...(await finish(w, d.length, { onProgress: (n) => progress.push(n) })) };
  });
}

for (const ranges of [true, false]) {
  const how = ranges ? 'the download goes on from the byte asked for' : 'the download starts again from the first byte';
  test(`dropped twice (${how}): YouTube holds the same bytes`, async () => {
    const { w, d } = await dropped[ranges]();
    expect(sha(w.data)).toBe(sha(d));
  });

  test(`dropped twice (${how}): the result is the video, the size and the hash of the whole file`, async () => {
    const { d, value } = await dropped[ranges]();
    expect(value).toStrictEqual({ video: { id: 'vid' }, bytes: SIZE, sha256: sha(d) });
  });

  test(`dropped twice (${how}): progress moves once a chunk`, async () => {
    const { progress } = await dropped[ranges]();
    expect(progress).toStrictEqual([MIB, 2 * MIB, 3 * MIB, 4 * MIB, SIZE]);
  });

  test(`dropped twice (${how}): each part starts where the last ended, in whole chunks but the last`, async () => {
    const { w } = await dropped[ranges]();
    expect(w.stats.bodies).toStrictEqual([{ a: 0, length: MIB }, { a: MIB, length: MIB }, { a: 2 * MIB, length: MIB }, { a: 3 * MIB, length: MIB }, { a: 4 * MIB, length: 777 }]);
  });

  test(`dropped twice (${how}): the download is opened once for each drop, no more`, async () => {
    const { w } = await dropped[ranges]();
    expect(w.kinds('get').length).toBe(3);
  });

  test(`dropped twice (${how}): nothing is left running and nothing was left unhandled`, async () => {
    const { w, stray } = await dropped[ranges]();
    expect({ running: w.running(), stray }).toStrictEqual({ running: IDLE, stray: [] });
  });
}

// ---- going on from a byte YouTube holds

const FROM = MIB + 256 * 1024;
const resumed = scene(async () => {
  const d = randomBytes(3 * MIB + 777);
  const w = world(d, { readMs: 4, sendMs: 8, held: FROM });
  return { w, d, ...(await finish(w, d.length, { from: FROM })) };
});

test('goes on from `from`: sending starts there', async () => {
  const { w, d } = await resumed();
  expect(w.kinds('put').map((c) => c.range)).toStrictEqual([`bytes ${FROM}-${2 * MIB - 1}/${d.length}`, `bytes ${2 * MIB}-${3 * MIB - 1}/${d.length}`, `bytes ${3 * MIB}-${d.length - 1}/${d.length}`]);
});

test('goes on from `from`: YouTube holds the file exactly once', async () => {
  const { w, d } = await resumed();
  expect(sha(w.data)).toBe(sha(d));
});

test('goes on from `from`: the hash still covers the whole file', async () => {
  const { d, value } = await resumed();
  expect(value.sha256).toBe(sha(d));
});

// ---- Stop

const stoppedMidFile = scene(async () => {
  const d = randomBytes(8 * MIB);
  const w = world(d, { readMs: 30, sendMs: 30 });
  const ac = new AbortController();
  let atStop = null;
  setTimeout(() => { atStop = { readers: w.live.readers, puts: w.live.puts }; ac.abort(); }, 100); // mid-file
  const out = await finish(w, d.length, { signal: ac.signal });
  const callsAtEnd = w.calls.length;
  await vi.runAllTimersAsync();
  return { w, d, atStop, callsAtEnd, ...out };
});

test('Stop mid-file comes while a read and a send are both under way', async () => {
  const { atStop } = await stoppedMidFile();
  expect(atStop).toStrictEqual({ readers: 1, puts: 1 });
});

test('Stop mid-file ends the upload as stopped, part sent', async () => {
  const { error, w } = await stoppedMidFile();
  expect({ name: error.name, have: w.have }).toStrictEqual({ name: 'AbortError', have: 2 * MIB });
});

test('Stop mid-file leaves nothing running', async () => {
  const { w } = await stoppedMidFile();
  expect(w.running()).toStrictEqual(IDLE);
});

test('after Stop, nothing new is asked for', async () => {
  const { w, callsAtEnd } = await stoppedMidFile();
  expect(w.calls.length).toBe(callsAtEnd);
});

// The first send fails and waits 1 s to retry, while the second chunk is being read: Stop comes then.
const stoppedInRetry = scene(async () => {
  const d = randomBytes(4 * MIB);
  const w = world(d, { readMs: 30, sendMs: 1, putFaults: [500] });
  const ac = new AbortController();
  let atStop = null; let after = null;
  setTimeout(() => { atStop = { readers: w.live.readers }; ac.abort(); }, 40);
  setTimeout(() => { after = { readers: w.live.readers, fetches: w.live.fetches }; }, 45);
  const out = await finish(w, d.length, { signal: ac.signal, retryMs: 1000 });
  return { w, atStop, after, ...out };
});

test('Stop while a send waits to retry stops the read ahead at once', async () => {
  const { atStop, after } = await stoppedInRetry();
  expect({ atStop, after }).toStrictEqual({ atStop: { readers: 1 }, after: { readers: 0, fetches: 0 } });
});

const stoppedAtProgress = scene(async () => {
  const d = randomBytes(4 * MIB);
  const w = world(d, { readMs: 1, sendMs: 20 }); // the next chunk is always ready first
  const ac = new AbortController();
  let n = 0;
  return { w, d, ...(await finish(w, d.length, { signal: ac.signal, onProgress: () => { if (++n === 2) ac.abort(); } })) };
});

test('Stop from onProgress ends the upload as stopped', async () => {
  const { error } = await stoppedAtProgress();
  expect(error.name).toBe('AbortError');
});

test('Stop from onProgress sends nothing more, even with the next chunk already read', async () => {
  const { w } = await stoppedAtProgress();
  expect(w.kinds('put').map((c) => c.range)).toStrictEqual(['bytes 0-1048575/4194304', 'bytes 1048576-2097151/4194304']);
});

test('Stop from onProgress leaves nothing running', async () => {
  const { w } = await stoppedAtProgress();
  expect(w.running()).toStrictEqual(IDLE);
});

// ---- failures while a chunk is read ahead

/** The second chunk's download drops and waits 1 s to retry; the first chunk's send then fails. */
const sendFails = scene(async () => {
  const d = randomBytes(4 * MIB);
  const w = world(d, { readMs: 2, sendMs: 40, downloads: [{ dropAt: MIB + PIECE }], putFaults: [404] });
  const p = start(w, d.length, { retryMs: 1000 }).then(() => 'sent', (e) => e);
  await vi.advanceTimersByTimeAsync(999);
  const by999 = await Promise.race([p, 'not yet']);
  const running = w.running();
  await vi.runAllTimersAsync();
  return { w, by999, running };
});

test('a failed send ends the upload before the read\'s retry was due', async () => {
  const { by999 } = await sendFails();
  expect(errorOf(by999)).toStrictEqual([FatalError, 'The YouTube upload session expired.']);
});

test('a failed send stops the read at once, even while it waits to retry', async () => {
  const { running } = await sendFails();
  expect(running).toStrictEqual(IDLE);
});

test('a failed send: the download is not asked for again', async () => {
  const { w } = await sendFails();
  expect(w.kinds('get').length).toBe(1);
});

for (const [why, readMs, sendMs, downloads, error, gets] of [
  // Drops inside the second chunk, then every retry fails, all while the first chunk is sent.
  ['fails for good', 1, 100, [{ dropAt: MIB + PIECE }, ...Array(10).fill({ status: 500 })], [Error, 'Download answered HTTP 500'], 6],
  ['is refused, as it is not a video', 1, 60, [{ dropAt: MIB + PIECE }, { type: 'text/html' }], [FatalError, 'Expected a video, got "text/html".'], 2],
]) {
  const run = scene(async () => {
    const d = randomBytes(3 * MIB);
    const w = world(d, { readMs, sendMs, downloads });
    const progress = [];
    return { w, progress, ...(await finish(w, d.length, { onProgress: (n) => progress.push(n) })) };
  });

  test(`a read one chunk ahead that ${why}: the upload ends with that error`, async () => {
    const { error: e } = await run();
    expect(errorOf(e)).toStrictEqual(error);
  });

  test(`a read one chunk ahead that ${why}: the chunk being sent still finishes and is reported`, async () => {
    const { progress, w } = await run();
    expect({ progress, have: w.have }).toStrictEqual({ progress: [MIB], have: MIB });
  });

  test(`a read one chunk ahead that ${why}: tried as often as without reading ahead`, async () => {
    const { w } = await run();
    expect(w.kinds('get').length).toBe(gets);
  });

  test(`a read one chunk ahead that ${why}: nothing is left running and nothing was left unhandled`, async () => {
    const { w, stray } = await run();
    expect({ running: w.running(), stray }).toStrictEqual({ running: IDLE, stray: [] });
  });
}

test('YouTube retries still work while reading ahead', async () => {
  const d = randomBytes(3 * MIB + 5);
  const w = world(d, { readMs: 5, sendMs: 10, putFaults: [undefined, 500, undefined, 503] });
  const { value } = await finish(w, d.length);
  expect({ held: sha(w.data), sha256: value.sha256 }).toStrictEqual({ held: sha(d), sha256: sha(d) });
});
