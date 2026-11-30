// "Remove access" and "finish first" (lib/records.js, ui/account.js): what is kept of a moved video when the
// YouTube side is forgotten, why a forgotten one can never be deleted or moved again, the counts and lines of
// "finish first", and the Web Store zip. The dialogs themselves are in test/dom/account-dialogs.test.mjs.
import { test, expect, beforeAll } from 'vitest';
import { installChrome } from '../support/chrome.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { forgetYouTube, forgetYouTubeStored, forgetAll, finishCounts } from '../../extension/lib/records.js';
import { unsafeReasons } from '../../extension/lib/gate.js';
import { movedReasons } from '../../extension/lib/trash.js';
import { rowState, placeOf, canCopy, gate, factsFor } from '../../extension/ui/rows.js';
import { finishLines, forgetWarning } from '../../extension/ui/account.js';

const SHA = 'a'.repeat(64);
const moved = (o = {}) => ({ state: 'uploaded', id: 'yt1', sha256: SHA, size: 100, fileName: 'IMG_1.MOV', channel: 'UC', privacy: 'unlisted', at: '2026-11-01T10:00:00Z', ...o });
const video = () => ({ id: 'yt1', snippet: { channelId: 'UC' }, status: { uploadStatus: 'processed', privacyStatus: 'unlisted' }, processingDetails: { processingStatus: 'succeeded' }, fileDetails: { fileSize: '100', videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }] } });
const details = () => ({ key: 'K', size: 100, width: 3840, height: 2160, original: true, sharedAlbums: [], contentId: 'c', fileName: 'IMG_1.MOV', timestamp: 1 });

// ---- forgetYouTube: the Google Photos side stays, the YouTube side goes

for (const [what, record, kept] of [
  ['a moved video stays uploaded, with no id', moved(),
    { state: 'uploaded', size: 100, sha256: SHA, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', forgotten: true }],
  ['a deleted one keeps when it was deleted', moved({ deletedAt: '2026-11-02T10:00:00Z' }),
    { state: 'uploaded', size: 100, sha256: SHA, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', deletedAt: '2026-11-02T10:00:00Z', forgotten: true }],
  ['one still being sent is never sent again by itself', { state: 'sending', sessionUri: 'https://www.googleapis.com/upload/x', size: 50, fileName: 'IMG_2.MOV', channel: 'UC', privacy: 'private', at: 't' },
    { state: 'uncertain', size: 50, fileName: 'IMG_2.MOV', at: 't', forgotten: true }],
  ['one not known stays not known', { state: 'uncertain', sessionUri: 'https://www.googleapis.com/upload/y', size: 60, channel: 'UC', privacy: 'public', at: 't' },
    { state: 'uncertain', size: 60, at: 't', forgotten: true }],
  ['a hash that is null is not kept', moved({ sha256: null }),
    { state: 'uploaded', size: 100, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', forgotten: true }],
  ['anything else in the record goes', moved({ foundAt: 't', title: 'x' }),
    { state: 'uploaded', size: 100, sha256: SHA, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', forgotten: true }],
]) {
  test(`forgetting YouTube: ${what}`, () => {
    expect([...forgetYouTube(new Map([['K', record]]))]).toStrictEqual([['K', kept]]);
  });
}

test('forgetting YouTube does not change the records it is given', () => {
  const before = new Map([['K', moved()]]);
  forgetYouTube(before);
  expect(before.get('K')).toStrictEqual(moved());
});

test('forgetting YouTube twice changes nothing more', () => {
  const once = forgetYouTube(new Map([['K', moved()], ['S', { state: 'sending', sessionUri: 'u', size: 5 }]]));
  expect([...forgetYouTube(once)]).toStrictEqual([...once]);
});

test('an empty record is left out', () => {
  expect([...forgetYouTube(new Map([['K', null]]))]).toStrictEqual([]);
});

// ---- a forgotten video can never be deleted, moved again, or offered in step 1

const forgotten = () => forgetYouTube(new Map([['K', moved()]])).get('K');
const rules = (record) => ({ record, details: details(), video: video(), channelId: 'UC' });

test('the same video with its YouTube side passes the gate, so only the forgetting holds it back', () => {
  expect(unsafeReasons(rules(moved()))).toStrictEqual([]);
});

for (const [what, record] of [
  ['as forgotten', forgotten()],
  ['even with its channel put back', { ...forgotten(), channel: 'UC' }],
]) {
  test(`the gate refuses a forgotten video ${what}`, () => {
    expect(unsafeReasons(rules(record))).toStrictEqual(['no finished upload on record']);
  });
}

test('the delete path refuses a forgotten video', () => {
  expect(movedReasons({ ...rules(forgotten()), duration: 5 })).toStrictEqual(['no finished upload on record']);
});

test('step 3 never takes a forgotten video', () => {
  expect(gate(rules(forgotten()))).toStrictEqual(['no finished upload on record']);
});

for (const [what, c] of [
  ['signed in, YouTube not asked', { channelId: 'UC', asked: new Set(), statuses: new Map() }],
  ['not signed in', { channelId: null }],
  ['YouTube answered for a video with no id', { channelId: 'UC', asked: new Set([undefined]), statuses: new Map([[undefined, video()]]) }],
]) {
  test(`a forgotten video is "moved before" in step 2, never in step 1 or 3 (${what})`, () => {
    const st = rowState({ key: 'K', size: 100, original: true, record: forgotten() }, { failed: new Map(), held: new Map(), ready: new Set(['K']), ...c });
    expect([st.s, st.ax, canCopy(st.s), placeOf(st, [], { ready: true })]).toStrictEqual(['again', 'Moved before. Not found on YouTube yet.', false, 'stays']);
  });
}

test('its pair view does not claim the upload broke off: the bytes were checked when it was sent', () => {
  const r = forgotten();
  const st = rowState({ key: 'K', size: 100, original: true, record: r }, { channelId: 'UC', failed: new Map(), asked: new Set(), statuses: new Map() });
  const every = factsFor({ key: 'K', size: 100, record: r }, st, details(), undefined).find((f) => f.name === 'Every byte');
  expect([every.a, every.b, every.m]).toStrictEqual(['Read to the end', 'All arrived', 'same']);
});

// ---- the stored records, on chrome.storage.local

test('Remove access with the box off: stored upload records lose only their YouTube side', async () => {
  const chrome = installChrome({ local: {
    'upload:K': moved(), 'upload:S': { state: 'sending', sessionUri: 'u', size: 5, channel: 'UC', at: 't' },
    'mark:B': { decision: 'bare', at: 't' }, 'trash:K': { state: 'trashed', contentId: 'c', fileName: 'IMG_1.MOV', size: 100, at: 't' }, other: 1,
  } });
  expect(await forgetYouTubeStored()).toBe(2);
  expect(chrome.storage.local.data).toStrictEqual({
    'upload:K': { state: 'uploaded', size: 100, sha256: SHA, fileName: 'IMG_1.MOV', at: '2026-11-01T10:00:00Z', forgotten: true },
    'upload:S': { state: 'uncertain', size: 5, at: 't', forgotten: true },
    'mark:B': { decision: 'bare', at: 't' }, 'trash:K': { state: 'trashed', contentId: 'c', fileName: 'IMG_1.MOV', size: 100, at: 't' }, other: 1,
  });
});

test('an upload record from 0.1, with no state, is kept as uploaded', async () => {
  const chrome = installChrome({ local: { 'upload:K': { id: 'yt1', size: 100, channel: 'UC' } } });
  await forgetYouTubeStored();
  expect(chrome.storage.local.data).toStrictEqual({ 'upload:K': { state: 'uploaded', size: 100, forgotten: true } });
});

test('Remove and forget: every upload, mark and trash record goes, so the counter is 0; the rest is left to Sign out', async () => {
  const chrome = installChrome({ local: {
    'upload:K': moved(), 'upload:L': moved({ forgotten: true }), 'mark:B': { decision: 'bare' }, 'trash:K': { state: 'trashed', size: 100 }, 'trash:B': { state: 'gone', size: 7 },
    channel: { id: 'UC' }, other: 1,
  } });
  expect(await forgetAll()).toBe(5);
  expect(chrome.storage.local.data).toStrictEqual({ channel: { id: 'UC' }, other: 1 });
});

test('Remove and forget with nothing to forget forgets nothing', async () => {
  const chrome = installChrome({ local: { channel: { id: 'UC' } } });
  expect(await forgetAll()).toBe(0);
  expect(chrome.storage.local.data).toStrictEqual({ channel: { id: 'UC' } });
});

// ---- finish first: the counts come from the records, and each count that is not 0 gets its line

const recs = (...list) => new Map(list.map((r, i) => [`k${i}`, r]));
for (const [what, records, choices, counts] of [
  ['nothing', new Map(), undefined, { done: 0, left: 0, sending: 0 }],
  ['moved and deleted', recs(moved({ deletedAt: 't' }), moved({ deletedAt: 't', forgotten: true })), undefined, { done: 2, left: 0, sending: 0 }],
  ['moved, still in Google Photos, also forgotten', recs(moved(), moved({ forgotten: true, id: undefined })), undefined, { done: 0, left: 2, sending: 0 }],
  ['still uploading, or not known', recs({ state: 'sending' }, { state: 'uncertain' }), undefined, { done: 0, left: 0, sending: 2 }],
  ['an empty record counts nothing', recs(null), undefined, { done: 0, left: 0, sending: 0 }],
  ['ready to move and ready to delete, not those with a record', recs(moved()),
    { going: new Map([['G1', {}], ['G2', {}], ['k0', {}]]), marks: new Map([['D1', {}], ['k0', {}]]) }, { done: 0, left: 1, sending: 0, ready: 2, toDelete: 1 }],
]) {
  test(`finish first counts: ${what}`, () => {
    expect(finishCounts(records, choices)).toStrictEqual(counts);
  });
}

const said = (counts) => finishLines(counts).map((l) => (l.strong ?? '') + l.text);
for (const [counts, lines] of [
  [{ done: 24, left: 5, sending: 2 }, [
    '24 moved videos are deleted from Google Photos. Nothing to do.',
    '5 moved videos are still in Google Photos. Delete them here first, or the new version may move them again.',
    '2 are still uploading. Wait until YouTube has them.',
  ]],
  [{ done: 1, left: 1, sending: 1 }, [
    '1 moved video is deleted from Google Photos. Nothing to do.',
    '1 moved video is still in Google Photos. Delete it here first, or the new version may move it again.',
    '1 is still uploading. Wait until YouTube has it.',
  ]],
  [{ done: 0, left: 0, sending: 0, ready: 1, toDelete: 2 }, ['1 video is ready to move.', '2 videos are ready to delete.']],
  [{ done: 0, left: 0, sending: 0, ready: 2, toDelete: 1 }, ['2 videos are ready to move.', '1 video is ready to delete.']],
  [{ done: 0, left: 0, sending: 0 }, []],
]) {
  test(`finish first lines for ${JSON.stringify(counts)}`, () => {
    expect(said(counts)).toStrictEqual(lines);
  });
}

for (const [moved_, counter, warning] of [
  [36, '14.60 GB', '36 videos you moved would look new again, and could be moved to YouTube twice. This cannot be undone. The 14.60 GB counter starts again at 0.'],
  [1, '', '1 video you moved would look new again, and could be moved to YouTube twice. This cannot be undone.'],
  [0, '', 'This cannot be undone.'],
]) {
  test(`the forget warning for ${moved_} moved, counter "${counter}"`, () => {
    expect(forgetWarning(moved_, counter)).toBe(warning);
  });
}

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
