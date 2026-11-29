import { test, expect, beforeAll } from 'vitest';
import { installChrome } from '../support/chrome.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const store = {};
installChrome({ local: store });
import { forgetYouTube, forgetYouTubeStored, forgetAll, finishCounts, allRecords, allMarks, allTrash } from '../../extension/lib/records.js';
import { unsafeReasons } from '../../extension/lib/gate.js';
import { movedReasons } from '../../extension/lib/trash.js';
import { runQueue } from '../../extension/lib/queue.js';
import { rowState, placeOf, canCopy, gate, factsFor } from '../../extension/ui/rows.js';
import { finishLines, forgetWarning } from '../../extension/ui/account.js';

const SHA = 'a'.repeat(64);
const moved = (o = {}) => ({ state: 'uploaded', id: 'yt1', sha256: SHA, size: 100, fileName: 'IMG_1.MOV', channel: 'UC', privacy: 'unlisted', at: '2026-11-01T10:00:00Z', ...o });
const video = () => ({ id: 'yt1', snippet: { channelId: 'UC' }, status: { uploadStatus: 'processed', privacyStatus: 'unlisted' }, processingDetails: { processingStatus: 'succeeded' }, fileDetails: { fileSize: '100', videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }] } });
const details = () => ({ key: 'K', size: 100, width: 3840, height: 2160, original: true, sharedAlbums: [], contentId: 'c', fileName: 'IMG_1.MOV', timestamp: 1 });
const clear = () => { for (const k of Object.keys(store)) delete store[k]; };

test('forgetting YouTube keeps the Google Photos side and drops the rest', () => {
  const before = new Map([
    ['K', moved()],
    ['D', moved({ id: 'yt2', deletedAt: '2026-11-02T10:00:00Z' })],
    ['S', { state: 'sending', sessionUri: 'https://www.googleapis.com/upload/x', size: 50, fileName: 'IMG_2.MOV', channel: 'UC', privacy: 'private', at: 't' }],
    ['U', { state: 'uncertain', sessionUri: 'https://www.googleapis.com/upload/y', size: 60, fileName: 'IMG_3.MOV', channel: 'UC', privacy: 'public', at: 't' }],
  ]);
  const copy = structuredClone([...before]);
  const after = forgetYouTube(before);
  expect([...before], 'what it is given is not changed').toStrictEqual(copy);
  expect([...after.keys()], 'every Google Photos key stays').toStrictEqual(['K', 'D', 'S', 'U']);
  expect(after.get('K')).toStrictEqual({ state: 'uploaded', size: 100, sha256: SHA, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', forgotten: true });
  expect(after.get('D')).toStrictEqual({ state: 'uploaded', size: 100, sha256: SHA, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', deletedAt: '2026-11-02T10:00:00Z', forgotten: true });
  // Still being sent, or not known: never sent again by itself.
  expect(after.get('S')).toStrictEqual({ state: 'uncertain', size: 50, fileName: 'IMG_2.MOV', at: 't', forgotten: true });
  expect(after.get('U').state).toBe('uncertain');
  for (const r of after.values()) for (const k of ['id', 'channel', 'privacy', 'sessionUri']) expect(!(k in r), `${k} is dropped`).toBeTruthy();
  expect([...forgetYouTube(after)], 'doing it twice changes nothing').toStrictEqual([...after]);
});

test('a forgotten video can never be deleted, moved again, or offered in step 1', async () => {
  const r = forgetYouTube(new Map([['K', moved()]])).get('K');
  // The gate refuses it, even with a video that would pass.
  expect(unsafeReasons({ record: moved(), details: details(), video: video(), channelId: 'UC' }).length, 'the same video passes with its id').toBe(0);
  expect(unsafeReasons({ record: r, details: details(), video: video(), channelId: 'UC' })).toStrictEqual(['no finished upload on record']);
  expect(unsafeReasons({ record: { ...r, channel: 'UC' }, details: details(), video: video(), channelId: 'UC' })).toStrictEqual(['no finished upload on record']);
  expect(movedReasons({ record: r, details: details(), video: video(), channelId: 'UC', duration: 5 }).length).toBeTruthy();
  expect(gate({ record: r, details: details(), video: video(), channelId: 'UC' })).not.toBe('ready');
  // Step 2, as moved before; never step 1 or step 3.
  for (const c of [{ channelId: 'UC', asked: new Set(), statuses: new Map() }, { channelId: null }, { channelId: 'UC', asked: new Set([undefined]), statuses: new Map([[undefined, video()]]) }]) {
    const st = rowState({ key: 'K', size: 100, original: true, record: r }, { failed: new Map(), held: new Map(), ready: new Set(['K']), ...c });
    expect(st.s).toBe('again');
    expect(st.ax).toBe('Moved before. Not found on YouTube yet.');
    expect(canCopy(st.s)).toBe(false);
    expect(placeOf(st, [], { ready: true })).toBe('stays');
  }
  // Its pair view does not claim the upload broke off: the bytes were checked when it was sent.
  const st = rowState({ key: 'K', size: 100, original: true, record: r }, { channelId: 'UC', failed: new Map(), asked: new Set(), statuses: new Map() });
  const every = factsFor({ key: 'K', size: 100, record: r }, st, details(), undefined).find((f) => f.name === 'Every byte');
  expect([every.a, every.b, every.m]).toStrictEqual(['Read to the end', 'All arrived', 'same']);
  // Move skips it and starts no upload.
  const sessions = [];
  const setRecord = async () => expect.unreachable('nothing is written');
  const d = { channelId: 'UC', now: () => 't', getRecord: async () => r, setRecord, getAuth: async () => 'tok', getDetails: async () => details(), probe: async () => ({ state: 'finished', id: 'x' }), privacyOf: () => 'private', startSession: async () => { sessions.push(1); return 'uri'; }, stream: async () => expect.unreachable('nothing is sent') };
  const states = [];
  expect(await runQueue(['K'], d, { onState: (k, t) => states.push(t) })).toStrictEqual([{ key: 'K', result: 'skipped' }]);
  const u = forgetYouTube(new Map([['S', { state: 'sending', sessionUri: 'u', size: 50, channel: 'UC' }]])).get('S');
  expect(await runQueue(['S'], { ...d, getRecord: async () => u })).toStrictEqual([{ key: 'S', result: 'uncertain' }]);
  expect(sessions.length).toBe(0);
  expect(states).toStrictEqual(['Already uploaded']);
});

test('Remove access with the box off: stored records lose only their YouTube side', async () => {
  clear();
  Object.assign(store, {
    'upload:K': moved(), 'upload:S': { state: 'sending', sessionUri: 'u', size: 5, channel: 'UC', at: 't' },
    'mark:B': { decision: 'bare', at: 't' }, 'trash:K': { state: 'trashed', contentId: 'c', fileName: 'IMG_1.MOV', size: 100, at: 't' }, other: 1,
  });
  expect(await forgetYouTubeStored()).toBe(2);
  expect(store['upload:K']).toStrictEqual({ state: 'uploaded', size: 100, sha256: SHA, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', forgotten: true });
  expect(store['upload:S']).toStrictEqual({ state: 'uncertain', size: 5, at: 't', forgotten: true });
  expect(store['mark:B']).toStrictEqual({ decision: 'bare', at: 't' });
  expect(store['trash:K'].state, 'the counter is kept').toBe('trashed');
  expect(store.other).toBe(1);
});

test('Remove and forget: every upload, mark and trash record goes, and the counter is 0', async () => {
  clear();
  Object.assign(store, { 'upload:K': moved(), 'upload:L': moved({ forgotten: true }), 'mark:B': { decision: 'bare' }, 'trash:K': { state: 'trashed', size: 100 }, 'trash:B': { state: 'gone', size: 7 }, channel: { id: 'UC' }, other: 1 });
  expect(await forgetAll()).toBe(5);
  expect((await allRecords()).size).toBe(0);
  expect((await allMarks()).size).toBe(0);
  const counter = [...(await allTrash()).values()].filter((e) => ['trashed', 'gone'].includes(e.state)).reduce((t, e) => t + e.size, 0);
  expect(counter).toBe(0);
  expect(store, 'the rest is left to Sign out').toStrictEqual({ channel: { id: 'UC' }, other: 1 });
  expect(await forgetAll()).toBe(0);
});

test('finish first: the counts come from the records', () => {
  const m = (o) => new Map(o.map((r, i) => [`k${i}`, r]));
  expect(finishCounts(new Map())).toStrictEqual({ done: 0, left: 0, sending: 0 });
  expect(finishCounts(m([moved({ deletedAt: 't' }), moved({ deletedAt: 't' }), moved(), moved({ forgotten: true, id: undefined }), { state: 'sending' }, { state: 'uncertain' }, { state: 'uploaded', deletedAt: 't', forgotten: true }]))).toStrictEqual({ done: 3, left: 2, sending: 2 });
  // The lines: a count of 0 is not shown, and one video reads as one.
  expect(finishLines({ done: 24, left: 5, sending: 2 }).map((l) => (l.strong ?? '') + l.text)).toStrictEqual([
    '24 moved videos are deleted from Google Photos. Nothing to do.',
    '5 moved videos are still in Google Photos. Delete them here first, or the new version may move them again.',
    '2 are still uploading. Wait until YouTube has them.',
  ]);
  expect(finishLines({ done: 0, left: 1, sending: 0 }).map((l) => l.strong + l.text)).toStrictEqual(['1 moved video is still in Google Photos. Delete it here first, or the new version may move it again.']);
  expect(finishLines({ done: 1, left: 0, sending: 1 }).map((l) => (l.strong ?? '') + l.text)).toStrictEqual(['1 moved video is deleted from Google Photos. Nothing to do.', '1 is still uploading. Wait until YouTube has it.']);
  expect(finishLines({ done: 0, left: 0, sending: 0 })).toStrictEqual([]);
  // Review 0.16.0, item 21: choices in step 2 and step 3 are counted, never "Nothing left to finish".
  const recs = m([moved()]);
  const [k0] = [...recs.keys()];
  const fc = finishCounts(recs, { going: new Map([['G1', {}], ['G2', {}], [k0, {}]]), marks: new Map([['D1', {}]]) });
  expect(fc).toStrictEqual({ done: 0, left: 1, sending: 0, ready: 2, toDelete: 1 });
  expect(finishLines({ done: 0, left: 0, sending: 0, ready: 2, toDelete: 1 }).map((l) => l.strong)).toStrictEqual(['2 videos are ready to move.', '1 video is ready to delete.']);
});

test('the forget warning says what would be lost', () => {
  expect(forgetWarning(36, '14.60 GB')).toBe('36 videos you moved would look new again, and could be moved to YouTube twice. This cannot be undone. The 14.60 GB counter starts again at 0.');
  expect(forgetWarning(1, '')).toBe('1 video you moved would look new again, and could be moved to YouTube twice. This cannot be undone.');
  expect(forgetWarning(0, '')).toBe('This cannot be undone.');
});

// One real run of the pack script (and unzip) for the whole file, not inside a test.
const packed = {};
beforeAll(() => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const out = mkdtempSync(path.join(tmpdir(), 'pack-'));
  try {
    const zip = execFileSync('sh', [path.join(root, 'tools/pack-store.sh')], { env: { ...process.env, PACK_OUT: out } }).toString().trim();
    Object.assign(packed, { root, zip, files: readdirSync(out), config: execFileSync('unzip', ['-p', zip, 'config.js']).toString(), manifest: JSON.parse(execFileSync('unzip', ['-p', zip, 'manifest.json']).toString()) });
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('the Web Store zip has STORE_BUILD = true and no key; the unpacked copy is unchanged', () => {
  const { root, zip, files, config, manifest } = packed;
  expect(files).toStrictEqual([path.basename(zip)]);
  expect(config).toMatch(/^export const STORE_BUILD = true;$/m);
  expect(config).not.toMatch(/STORE_BUILD = false/);
  expect(!('key' in manifest)).toBeTruthy();
  const mine = JSON.parse(readFileSync(path.join(root, 'extension/manifest.json'), 'utf8'));
  expect(manifest.version).toBe(mine.version);
  expect({ ...manifest, key: mine.key }, 'only the key differs').toStrictEqual(mine);
  expect(readFileSync(path.join(root, 'extension/config.js'), 'utf8')).toMatch(/^export const STORE_BUILD = false;$/m);
});
