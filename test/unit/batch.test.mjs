import { test, expect } from 'vitest';
import fs from 'node:fs';
import { gate } from '../../extension/ui/rows.js';
import http from 'node:http';
import { unsafeReasons, confirmation, visibility, chosenVis, visName, visWho, VIS } from '../../extension/lib/gate.js';
import { runQueue } from '../../extension/lib/queue.js';
import { parseLibraryPage, parseBulkInfo, parseDetails, findInLibrary, BULK_FIELDS } from '../../extension/lib/photos.js';
import { progressLine } from '../../extension/lib/progress.js';
import { FatalError, StopError, probeSession } from '../../extension/lib/transfer.js';

const SHA = 'a'.repeat(64);
const CID = 'ContentIdContentIdContent01';
const good = () => ({
  channelId: 'ch',
  record: { state: 'uploaded', id: 'v1', sha256: SHA, size: 100, channel: 'ch' },
  details: { key: 'AF1QipA', size: 100, width: 2160, height: 3840, original: true, sharedAlbums: [], albums: [], contentId: CID },
  video: {
    id: 'v1', snippet: { channelId: 'ch' }, status: { uploadStatus: 'processed', privacyStatus: 'private' },
    processingDetails: { processingStatus: 'succeeded' },
    fileDetails: { fileSize: '100', videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }] },
  },
});

test('gate passes only a fully confirmed video', () => {
  expect(unsafeReasons(good())).toStrictEqual([]);
  const bad = {
    'no record': (g) => { g.record = null; },
    sending: (g) => { g.record.state = 'sending'; },
    'no hash': (g) => { g.record.sha256 = null; },
    'other channel record': (g) => { g.record.channel = 'x'; },
    'other channel video': (g) => { g.video.snippet.channelId = 'x'; },
    'no channel': (g) => { g.channelId = undefined; },
    'gone from YouTube': (g) => { g.video = undefined; },
    'wrong id': (g) => { g.video.id = 'v2'; },
    'gone from Photos': (g) => { g.details = null; },
    'not original': (g) => { g.details.original = false; },
    'size changed': (g) => { g.details.size = 101; },
    shared: (g) => { g.details.sharedAlbums = ['Trip']; },
    'shared unknown': (g) => { delete g.details.sharedAlbums; },
    processing: (g) => { g.video.processingDetails.processingStatus = 'processing'; },
    'uploaded only': (g) => { g.video.status.uploadStatus = 'uploaded'; },
    rejected: (g) => { g.video.status = { uploadStatus: 'rejected', rejectionReason: 'duplicate', privacyStatus: 'private' }; },
    unlisted: (g) => { g.video.status.privacyStatus = 'unlisted'; },
    'no status': (g) => { delete g.video.status; },
    'no processing': (g) => { delete g.video.processingDetails; },
    'no file details': (g) => { delete g.video.fileDetails; },
    'size differs': (g) => { g.video.fileDetails.fileSize = '99'; },
    'no size': (g) => { delete g.video.fileDetails.fileSize; },
    'no streams': (g) => { g.video.fileDetails.videoStreams = []; },
    'lower resolution': (g) => { g.video.fileDetails.videoStreams[0] = { widthPixels: 1920, heightPixels: 1080 }; },
    'no Photos size': (g) => { delete g.details.width; },
  };
  for (const [name, change] of Object.entries(bad)) {
    const g = good(); change(g);
    expect(unsafeReasons(g).length > 0, name).toBeTruthy();
  }
});

test('review 0.16.0 item 13: YouTube done but size or picture not reported yet is "not yet", never "stays"; a gap on the Google Photos side still holds it', async () => {
  const g = good(); delete g.video.fileDetails.videoStreams;
  expect(gate(g)).toBe(null);
  const g2 = good(); delete g2.video.fileDetails.fileSize; g2.video.fileDetails.videoStreams = [];
  expect(gate(g2)).toBe(null);
  const g3 = good(); delete g3.details.width; // Google Photos did not give its picture
  expect(Array.isArray(gate(g3)) && gate(g3).length).toBeTruthy();
  const g4 = good(); delete g4.video.fileDetails.videoStreams; g4.details.size = 101; // and something else is wrong
  expect(Array.isArray(gate(g4)) && gate(g4).length).toBeTruthy();
  const g5 = good(); g5.video.fileDetails.videoStreams[0] = { widthPixels: 1920, heightPixels: 1080 }; // reported, and lower
  expect(Array.isArray(gate(g5))).toBeTruthy();
  expect(gate(good())).toBe('ready');
});

// ---- queue
function queueWorld({ records = {}, failOn = {}, probe = { state: 'incomplete' }, original = true, choice = 'private', metaOf } = {}) {
  const w = { store: new Map(Object.entries(records)), sessions: [], given: [], metas: [], streams: [], sent: [], auth: 0, history: [] };
  w.d = {
    channelId: 'ch', now: () => 't',
    getRecord: async (k) => w.store.get(k) ?? null,
    setRecord: async (k, r) => { w.store.set(k, r); w.history.push([k, r.state]); },
    getAuth: async () => { w.auth++; return 'tok'; },
    getDetails: async (k) => ({ key: k, fileName: `${k}.MOV`, size: 10, original }),
    probe: async () => probe,
    privacyOf: () => choice,
    ...(metaOf && { metaOf }),
    startSession: async (x, privacy, meta) => { w.sessions.push(x.key); w.given.push(privacy); w.metas.push(meta); return 'uri'; },
    stream: async ({ key, sessionUri, from }) => {
      expect(w.store.get(key).state, 'recorded before any byte is sent').toBe('sending');
      w.streams.push(key);
      w.sent.push({ key, sessionUri, from });
      if (failOn[key]) throw failOn[key];
      return { video: { id: `id-${key}` }, bytes: 10, sha256: SHA };
    },
  };
  return w;
}

// Two at a time since v56: both start together, so only each video's own order is fixed.
test('queue uploads them all, renews sign-in for each, records each', async () => {
  const w = queueWorld();
  await runQueue(['a', 'b'], w.d);
  expect(w.streams).toStrictEqual(['a', 'b']);
  expect(w.auth).toBe(2);
  for (const k of ['a', 'b']) expect(w.history.filter(([x]) => x === k)).toStrictEqual([[k, 'sending'], [k, 'uploaded']]);
  expect(w.store.get('a').sessionUri).toBe(undefined);
});

test('queue never uploads a recorded video again', async () => {
  const w = queueWorld({ records: { a: { state: 'uploaded', id: 'x' }, b: { state: 'uncertain' } } });
  await runQueue(['a', 'b'], w.d);
  expect(w.streams).toStrictEqual([]);
});

test('queue asks YouTube about an interrupted upload first', async () => {
  const sending = { a: { state: 'sending', sessionUri: 'u', size: 10, channel: 'ch' } };
  let w = queueWorld({ records: sending, probe: { state: 'finished', id: 'yt' } });
  await runQueue(['a'], w.d);
  expect(w.streams).toStrictEqual([]);
  expect(w.store.get('a').id).toBe('yt');
  expect(w.store.get('a').sha256).toBe(null); // held back by the gate
  w = queueWorld({ records: sending, probe: { state: 'expired' } });
  await runQueue(['a'], w.d);
  expect(w.streams).toStrictEqual([]);
  expect(w.store.get('a').state).toBe('uncertain');
  w = queueWorld({ records: sending, probe: { state: 'incomplete', offset: 4 } });
  await runQueue(['a'], w.d);
  expect(w.streams).toStrictEqual(['a']);
  w = queueWorld({ records: { a: { ...sending.a, channel: 'other' } } });
  await runQueue(['a'], w.d);
  expect(w.streams).toStrictEqual([]);
});

// Stop, then Continue: YouTube still holds the first part. It goes on in the same session,
// from the byte YouTube confirms. A second session would be a second upload of the same video.
test('an interrupted upload goes on in the same session, never a new one', async () => {
  const sending = { a: { state: 'sending', sessionUri: 'u', size: 10, fileName: 'a.MOV', channel: 'ch', privacy: 'unlisted', at: 's' } };
  let w = queueWorld({ records: sending, probe: { state: 'incomplete', offset: 4 }, choice: 'public' });
  expect(await runQueue(['a'], w.d)).toStrictEqual([{ key: 'a', result: 'uploaded' }]);
  expect(w.sessions, 'no new upload session').toStrictEqual([]);
  expect(w.sent).toStrictEqual([{ key: 'a', sessionUri: 'u', from: 4 }]);
  expect(w.history, 'the sending record (and its address) is kept until it arrives').toStrictEqual([['a', 'uploaded']]);
  expect(w.store.get('a').privacy, 'what the first try was given').toBe('unlisted');
  // Nothing arrived yet: still the same session, from byte 0.
  w = queueWorld({ records: sending, probe: { state: 'incomplete', offset: 0 } });
  await runQueue(['a'], w.d);
  expect([w.sessions, w.sent]).toStrictEqual([[], [{ key: 'a', sessionUri: 'u', from: 0 }]]);
  // A failure while going on keeps the record, so the next try asks YouTube again.
  w = queueWorld({ records: sending, probe: { state: 'incomplete', offset: 4 }, failOn: { a: new FatalError('lost') } });
  await runQueue(['a'], w.d);
  expect(w.sessions).toStrictEqual([]);
  expect(w.store.get('a')).toStrictEqual(sending.a);
  // Google Photos now lists another size: the old session cannot take it, and no new one is started.
  w = queueWorld({ records: { a: { ...sending.a, size: 11 } }, probe: { state: 'incomplete', offset: 4 } });
  expect(await runQueue(['a'], w.d)).toStrictEqual([{ key: 'a', result: 'failed' }]);
  expect([w.sessions, w.streams]).toStrictEqual([[], []]);
  expect(w.store.get('a').state).toBe('sending');
  // YouTube does not answer: nothing is sent, and the record waits.
  w = queueWorld({ records: sending });
  w.d.probe = async () => { throw new Error('offline'); };
  await runQueue(['a'], w.d);
  expect([w.sessions, w.streams, w.store.get('a').state]).toStrictEqual([[], [], 'sending']);
});

test('queue sends the title and description chosen at Move; a try that goes on keeps its own session', async () => {
  const chosen = { a: { title: 'Cabin weekend, 2 Nov 2026', text: 'Filmed by Dana.' } };
  let w = queueWorld({ metaOf: (k) => chosen[k] ?? null });
  await runQueue(['a', 'b'], w.d);
  expect(w.metas).toStrictEqual([chosen.a, null]); // b: nothing chosen, so the defaults
  // Going on after Stop: the session YouTube holds already has its title, so no new one is started.
  const sending = { a: { state: 'sending', sessionUri: 'u', size: 10, fileName: 'a.MOV', channel: 'ch', privacy: 'private', at: 's' } };
  w = queueWorld({ records: sending, probe: { state: 'incomplete', offset: 4 }, metaOf: () => ({ title: 'changed since', text: '' }) });
  await runQueue(['a'], w.d);
  expect([w.sessions, w.metas, w.store.get('a').state]).toStrictEqual([[], [], 'uploaded']);
  // Without metaOf (an older caller) nothing breaks.
  w = queueWorld();
  await runQueue(['a'], w.d);
  expect(w.metas).toStrictEqual([null]);
});

test('one bad video is skipped; quota or sign-in problems stop everything', async () => {
  let w = queueWorld({ failOn: { a: new FatalError('bad file') } });
  await runQueue(['a', 'b'], w.d);
  expect(w.streams).toStrictEqual(['a', 'b']);
  expect(w.store.get('a').state).toBe('sending'); // asked about next time
  // Two at a time (v56): the other lane had started c already; b, in the middle, never starts.
  w = queueWorld({ failOn: { a: new StopError('quota') } });
  await expect(runQueue(['a', 'b', 'c'], w.d)).rejects.toThrow(/quota/);
  expect(w.streams).toStrictEqual(['a', 'c']);
  const f = new FatalError('x');
  w = queueWorld({ failOn: { a: f, b: f, c: f, d: f, e: f } });
  await expect(runQueue(['a', 'b', 'c', 'd', 'e'], w.d)).rejects.toThrow(/Three videos/);
  expect(w.streams.length >= 3 && !w.streams.includes('c'), `stopped after the third: ${w.streams}`).toBeTruthy();
  w = queueWorld({ original: false });
  await runQueue(['a'], w.d);
  expect(w.sessions).toStrictEqual([]);
});

test('queue stops when asked', async () => {
  const ac = new AbortController();
  const w = queueWorld();
  const stream = w.d.stream;
  w.d.stream = async (x) => { ac.abort(); return stream(x); };
  // Two at a time (v56): a and c were started together; b, in the middle, never starts.
  await expect(runQueue(['a', 'b', 'c'], w.d, { signal: ac.signal })).rejects.toThrow();
  expect(!w.streams.includes('b') && w.streams.includes('a'), `${w.streams}`).toBeTruthy();
});

test('interrupted session answers', async () => {
  const answers = { 308: [308, {}, ''], some: [308, { range: 'bytes=0-19' }, ''], override: [200, { 'x-http-status-code-override': '308', range: 'bytes=0-49' }, ''], 200: [200, {}, '{"id":"v"}'], 404: [404, {}, ''], empty: [200, {}, '{}'] };
  const want = { 308: 'incomplete', some: 'incomplete', override: 'incomplete', 200: 'finished', 404: 'expired', empty: 'expired' };
  const offset = { 308: 0, some: 20, override: 50 }; // how much YouTube holds
  for (const [name, [code, head, body]] of Object.entries(answers)) {
    let range;
    const s = http.createServer((q, r) => { range = q.headers['content-range']; r.writeHead(code, head); r.end(body); });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const p = await probeSession({ sessionUri: `http://127.0.0.1:${s.address().port}/`, size: 50, token: 't' });
    s.closeAllConnections(); s.close();
    expect(p.state, name).toBe(want[name]);
    expect(p.offset, name).toBe(offset[name]);
    expect(range).toBe('bytes */50');
  }
});

test('lists only own, finished videos', () => {
  const item = (key, { video = true, flags = [[1]], partial } = {}) => [key, ['https://x'], 5, 'd', 0, 5, 0, flags, null, null, null, null, partial ? [20] : null, video ? { 76647426: [1234] } : {}];
  const page = parseLibraryPage([[item('AF1QipA'), item('AF1QipB', { video: false }), item('AF1QipC', { flags: [[27]] }), item('AF1QipD', { partial: true }), item('AF1QipE', { flags: null })], 'next']);
  expect(page.videos.map((v) => v.key)).toStrictEqual(['AF1QipA']);
  expect(page.scanned).toBe(5);
  expect(page.next).toBe('next');
  expect(() => parseLibraryPage({ error: 1 })).toThrow(StopError);
});

test('reads sizes and quality, ignoring unrequested items', () => {
  const row = (key, q) => { const d = []; d[3] = 'a.MOV'; d[9] = 7; d.push([1, 7, q]); return [key, d]; };
  const m = parseBulkInfo([[null, [row('AF1QipA', 2), row('AF1QipB', 1), row('AF1QipZ', 2)]]], ['AF1QipA', 'AF1QipB']);
  expect([...m.keys()]).toStrictEqual(['AF1QipA', 'AF1QipB']);
  expect(m.get('AF1QipA').original).toBe(true);
  expect(m.get('AF1QipB').original).toBe(false);
  const short = []; short[3] = 'a.MOV'; short[9] = 7; short.push([2]); // what Google sends without the quality field
  expect(parseBulkInfo([[null, [['AF1QipA', short]]]], ['AF1QipA']).get('AF1QipA').original).toBe(undefined);
  expect(() => parseBulkInfo(null, [])).toThrow(StopError);
});

const meta = (title, shared) => ({ 72930366: [null, title, null, 1, shared] });
test('an unreadable album list stops rather than counting as unshared', () => {
  const d = []; d[0] = 'AF1QipA'; d[2] = 'a.MOV'; d[5] = 1; d[30] = [1, 1, 2];
  d[19] = [['AF1QipAlbum', meta('Trip', true)]];
  expect(parseDetails([d], 'AF1QipA').sharedAlbums).toStrictEqual(['Trip']);
  d[19] = [['AF1QipAlbum', {}]];
  expect(() => parseDetails([d], 'AF1QipA')).toThrow(StopError);
});

test('the code can only move one video to the trash, from one place, and cannot change an album', async () => {
  const dirs = ['', 'lib/', 'ui/'];
  const read = (end) => dirs.flatMap((d) => {
    const dir = new URL(`../../extension/${d}`, import.meta.url);
    return fs.readdirSync(dir).filter((f) => end.test(f)).map((f) => fs.readFileSync(new URL(f, dir), 'utf8'));
  }).join('\n');
  const all = read(/\.js$/);
  // Remove-from-album and locked-folder calls, and HTTP DELETE.
  expect(all).not.toMatch(/ycV3Nd|StLnCe|LjmOue|method: 'DELETE'/);
  // Making, filling or reading what is in an album, and the two albums of earlier versions.
  expect(all).not.toMatch(/OXvT9d|E1Cajb|snAcKc|createAlbum|addToAlbum|albumItems|listAlbums|albumKey/i);
  // v60 (owner: "Album name"): the album list is read once, read-only, only for the share link of a shared album.
  expect(all.match(/Z5xsfc/g).length).toBe(1);
  expect(all).toMatch(/rpc\(tabId, 'Z5xsfc', \[next, null, null, null, 1, null, null, 100, \[2\], 5\]\)/);
  expect(read(/\.(js|html|css|json)$/)).not.toMatch(/Safe to delete|Delete without a copy/i);
  expect(all.match(/XwAOJf/g).length).toBe(1);
  expect(all).toMatch(/\['XwAOJf', \[null, 1, \[contentId\], 3\]\]/);
  expect(all.match(/trashCall\(/g).length).toBe(1); // where it is sent
  expect(all.match(/trashOne\(/g).length).toBe(3); // defined, behind the one button, and in the loop for several
  expect(all.match(/moveToTrash\(/g).length).toBe(3); // defined, handed over, and the one use
});

test('finds wanted videos and stops reading once well past them', async () => {
  const day = 86400_000; let read = 0;
  const page = async function* () {
    for (const [keys, oldest] of [[['a'], 100 * day], [['b'], 90 * day], [['c'], 10 * day], [['d'], 1 * day]]) { read++; yield { videos: keys.map((key) => ({ key })), scanned: 1, oldest }; }
  };
  const find = async (w) => { read = 0; return [...await findInLibrary(1, w, null, page())]; };
  expect(await find([{ key: 'a', timestamp: 100 * day }])).toStrictEqual(['a']);
  expect(read).toBe(1);
  // Trashed: read past its date, then not found.
  expect(await find([{ key: 'zz', timestamp: 95 * day }])).toStrictEqual([]);
  expect(read).toBe(2);
  expect(await find([{ key: 'a', timestamp: 100 * day }, { key: 'c', timestamp: 12 * day }])).toStrictEqual(['a', 'c']);
  // Unknown date: read everything.
  expect(await find([{ key: 'zz' }])).toStrictEqual([]);
  expect(read).toBe(4);
  expect(await find([])).toStrictEqual([]);
});

test('asks for size and quality at the positions Google expects', () => {
  // Checked on a real account: with the last [] at 34, quality is missing.
  expect(BULK_FIELDS.length).toBe(36);
  expect(BULK_FIELDS.flatMap((x, i) => (x === null ? [] : [i]))).toStrictEqual([24, 35]);
});

test('progress line shows overall and per-video percent, speed and time left', () => {
  const base = { index: 2, count: 3, name: 'B.MOV', part: 0.5, bytes: 60e6, total: 120e6, sent: 60e6, seconds: 20 };
  expect(progressLine(base)).toBe('50% · video 2 of 3: B.MOV 50% · 60 MB of 120 MB · 3.0 MB/s · about 20 s left');
  expect(progressLine({ ...base, seconds: 1 })).toBe('50% · video 2 of 3: B.MOV 50% · 60 MB of 120 MB');
  expect(progressLine({ ...base, bytes: 119.9e6 })).toMatch(/^99%/);
  expect(progressLine({ ...base, total: 60e9, bytes: 6e9 })).toMatch(/about 5\.0 h left/);
  expect(progressLine({ ...base, bytes: 0, total: 0, part: undefined })).toMatch(/^0%/);
  // Skipped videos count as done but do not inflate the speed.
  expect(progressLine({ ...base, sent: 20e6 })).toMatch(/1\.0 MB\/s/);
});

test('confirmation repeats only what YouTube reports', () => {
  const c = (change = () => {}) => { const x = good(); change(x); return confirmation(x.record, x.video, 'ch'); };
  expect(c()).toStrictEqual({ mark: '✓', level: 'good', text: 'YouTube received all 100 bytes · Private · 3840×2160 · processing finished.' });
  expect(c((x) => { x.video.processingDetails.processingStatus = 'processing'; }).level).toBe('wait');
  expect(c((x) => { delete x.video.fileDetails; }).level).toBe('wait');
  expect(c((x) => { x.video = undefined; }).level).toBe('bad');
  expect(c((x) => { x.video.fileDetails.fileSize = '99'; }).text).toMatch(/99 of 100/);
  expect(c((x) => { x.video.status.privacyStatus = 'public'; }).text).toBe('It is Public on YouTube, but you chose Private.');
  expect(c((x) => { delete x.video.status.privacyStatus; }).text).toBe('YouTube did not say who can watch it.');
  expect(c((x) => { x.video.status = { uploadStatus: 'rejected', rejectionReason: 'duplicate', privacyStatus: 'private' }; }).text).toMatch(/duplicate/);
  expect(c((x) => { x.video.snippet.channelId = 'other'; }).level).toBe('bad');
});

// ---- who may watch it
test('the visibility YouTube reports is judged against the choice, by direction', () => {
  const r = (privacy) => Object.freeze({ state: 'uploaded', id: 'v1', privacy });
  const y = (privacyStatus) => ({ status: { privacyStatus } });
  const want = {
    private: { private: 'same', unlisted: 'less', public: 'less' },
    unlisted: { private: 'more', unlisted: 'same', public: 'less' },
    public: { private: 'more', unlisted: 'more', public: 'same' },
  };
  for (const chosen of VIS) {
    for (const actual of VIS) {
      const rec = r(chosen);
      expect(visibility(rec, y(actual)), `${chosen} ${actual}`).toStrictEqual({ chosen, actual, way: want[chosen][actual] });
      expect(rec.privacy).toBe(chosen); // the choice is never overwritten
    }
    for (const odd of [undefined, null, '', 'Private', 'PUBLIC', 'unlisted ', 'constructor', 'toString', 1, {}, ['private']]) {
      expect(visibility(r(chosen), y(odd)), String(odd)).toStrictEqual({ chosen, actual: null, way: 'unknown' });
    }
    expect(visibility(r(chosen), {})).toStrictEqual({ chosen, actual: null, way: 'unknown' });
    expect(visibility(r(chosen), undefined)).toStrictEqual({ chosen, actual: null, way: 'unknown' });
  }
  // Uploads from before the choice existed, or an unreadable choice, count as Private.
  for (const rec of [{ state: 'uploaded' }, { privacy: undefined }, { privacy: 'Public' }, { privacy: 'constructor' }, { privacy: 2 }, null, undefined]) {
    expect(chosenVis(rec)).toBe('private');
    expect(visibility(rec, y('unlisted'))).toStrictEqual({ chosen: 'private', actual: 'unlisted', way: 'less' });
    expect(visibility(rec, y('private'))).toStrictEqual({ chosen: 'private', actual: 'private', way: 'same' });
  }
  expect(VIS).toStrictEqual(['private', 'unlisted', 'public']);
  expect(VIS.map(visName)).toStrictEqual(['Private', 'Unlisted', 'Public']);
  expect(VIS.map(visWho)).toStrictEqual(['Only you', 'Anyone with the link', 'Anyone']);
  expect(visName('x')).toBe(null); expect(visWho(undefined)).toBe(null);
});

test('the gate passes what is as private as chosen, or more, and blocks the rest', () => {
  for (const chosen of VIS) {
    for (const actual of VIS) {
      const g = good(); g.record.privacy = chosen; g.video.status.privacyStatus = actual;
      const less = VIS.indexOf(actual) > VIS.indexOf(chosen);
      expect(unsafeReasons(g), `${chosen} ${actual}`).toStrictEqual(less ? [`privacy is ${actual}, not ${chosen}`] : []);
      const c = confirmation(g.record, g.video, 'ch');
      expect([c.level, c.text], `${chosen} ${actual}`).toStrictEqual(less
        ? ['bad', `It is ${visName(actual)} on YouTube, but you chose ${visName(chosen)}.`]
        : ['good', `YouTube received all 100 bytes · ${visName(actual)} · 3840×2160 · processing finished.`]);
    }
    for (const odd of [undefined, '', 'Private', 'secret']) {
      const g = good(); g.record.privacy = chosen; g.video.status.privacyStatus = odd;
      expect(unsafeReasons(g)).toStrictEqual([`privacy is unknown, not ${chosen}`]);
      expect(confirmation(g.record, g.video, 'ch').level).toBe('bad');
    }
  }
  const legacy = good(); delete legacy.record.privacy; legacy.video.status.privacyStatus = 'unlisted';
  expect(unsafeReasons(legacy)).toStrictEqual(['privacy is unlisted, not private']);
  legacy.video.status.privacyStatus = 'private';
  expect(unsafeReasons(legacy)).toStrictEqual([]);
});

test('the queue sends and records the choice of this press, or of the try it continues', async () => {
  // Fresh.
  let w = queueWorld({ choice: 'unlisted' });
  await runQueue(['a'], w.d);
  expect(w.given).toStrictEqual(['unlisted']);
  expect(w.history).toStrictEqual([['a', 'sending'], ['a', 'uploaded']]);
  expect(w.store.get('a').privacy).toBe('unlisted');
  // The 'sending' record carried it as well, before any byte was sent.
  w = queueWorld({ choice: 'public' });
  const seen = [];
  const stream = w.d.stream; w.d.stream = async (x) => { seen.push(w.store.get(x.key).privacy); return stream(x); };
  await runQueue(['a'], w.d);
  expect(seen).toStrictEqual(['public']);
  expect(w.store.get('a').privacy).toBe('public');
  // Recovered: kept from the 'sending' record, nothing sent again.
  const sending = (o) => ({ a: { state: 'sending', sessionUri: 'u', size: 10, channel: 'ch', ...o } });
  w = queueWorld({ records: sending({ privacy: 'unlisted' }), probe: { state: 'finished', id: 'yt' }, choice: 'public' });
  await runQueue(['a'], w.d);
  expect(w.given).toStrictEqual([]);
  expect(w.store.get('a').privacy).toBe('unlisted');
  expect(w.store.get('a').state).toBe('uploaded');
  // Gone on with in its own session: the earlier try's choice, not this press's. No new session is given one.
  w = queueWorld({ records: sending({ privacy: 'unlisted' }), choice: 'public' });
  await runQueue(['a'], w.d);
  expect([w.given, w.streams]).toStrictEqual([[], ['a']]);
  expect(w.store.get('a').privacy).toBe('unlisted');
  // A try from before the choice existed was Private, whatever this press says.
  w = queueWorld({ records: sending({}), choice: 'public' });
  await runQueue(['a'], w.d);
  expect([w.given, w.streams]).toStrictEqual([[], ['a']]);
  expect(w.store.get('a').privacy).toBe('private');
  // No readable choice: nothing is started.
  for (const choice of [undefined, null, '', 'Public', 'secret']) {
    w = queueWorld();
    w.d.privacyOf = () => choice;
    const done = await runQueue(['a'], w.d);
    expect([w.sessions, w.streams, w.history], String(choice)).toStrictEqual([[], [], []]);
    expect(done).toStrictEqual([{ key: 'a', result: 'failed' }]);
  }
});
