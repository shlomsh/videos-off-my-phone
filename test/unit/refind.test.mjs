import { test, expect } from 'vitest';
import { originalOf, sameName, sameSize, matchUploads, toFind, relink, REFRESH_MS } from '../../extension/lib/refind.js';
import { descriptionFor } from '../../extension/lib/meta.js';
import { forgetYouTube } from '../../extension/lib/records.js';
import { unsafeReasons, visibility } from '../../extension/lib/gate.js';

const SHA = 'a'.repeat(64);
const rec = { state: 'uploaded', size: 2_020_000_000, fileName: 'IMG_3968.MOV', sha256: SHA, at: '2026-11-01T10:00:00Z', forgotten: true };
const yt = (id, o = {}) => ({
  id, snippet: { channelId: 'UC', title: o.title ?? '2 Nov 2026', description: o.description ?? '' },
  fileDetails: { fileSize: String(o.size ?? rec.size), ...(o.fileName !== undefined && { fileName: o.fileName }) },
});

test('the name comes from fileDetails.fileName first, when YouTube gives it', () => {
  expect(sameName(rec, yt('a', { fileName: 'IMG_3968.MOV' }))).toBe(true);
  // Title and description say nothing: the file name alone is enough.
  expect(sameName(rec, yt('a', { fileName: 'IMG_3968.MOV', title: 'Cabin weekend', description: 'Filmed by Dana.' }))).toBe(true);
});

test('without fileDetails.fileName, the "Original file:" line is used', () => {
  expect(sameName(rec, yt('a', { description: descriptionFor('Filmed by Dana.', 'IMG_3968.MOV') }))).toBe(true);
  expect(sameName(rec, yt('a', { fileName: '', description: 'Original file: IMG_3968.MOV' }))).toBe(true);
  // The last such line counts; spaces at its end do not.
  expect(originalOf('Original file: OTHER.MOV\nmore\n\nOriginal file: IMG_3968.MOV  ')).toBe('IMG_3968.MOV');
  expect(originalOf('Filmed by Dana.')).toBe('');
  expect(originalOf(undefined)).toBe('');
  // Words around the line, or a line someone changed, are not the line.
  expect(sameName(rec, yt('a', { description: 'See Original file: IMG_3968.MOV' }))).toBe(false);
  expect(sameName(rec, yt('a', { description: 'Original file: IMG_3968.mov' }))).toBe(false);
});

test('without either, the title: uploads from before v50 have the file name as their title', () => {
  expect(sameName(rec, yt('a', { title: 'IMG_3968.MOV' }))).toBe(true);
  expect(sameName({ ...rec, fileName: 'a<b>.MOV' }, yt('a', { title: 'ab.MOV' }))).toBe(true);
  const long = `${'x'.repeat(120)}.MOV`;
  expect(sameName({ ...rec, fileName: long }, yt('a', { title: 'x'.repeat(100) }))).toBe(true);
  expect(sameName(rec, yt('a', { title: 'IMG_3968' }))).toBe(false);
  expect(sameName(rec, yt('a', { title: 'Cabin weekend' }))).toBe(false);
});

test('a fileDetails.fileName that is there but different falls through to the next source', () => {
  // YouTube may fill it with something of its own for API uploads; that must not hide the line.
  expect(sameName(rec, yt('a', { fileName: 'videoplayback', description: 'Original file: IMG_3968.MOV' }))).toBe(true);
  expect(sameName(rec, yt('a', { fileName: 'videoplayback', title: 'IMG_3968.MOV' }))).toBe(true);
  expect(sameName(rec, yt('a', { fileName: 'videoplayback' }))).toBe(false);
});

test('the size must be exactly the same', () => {
  expect(sameSize(rec, yt('a'))).toBe(true);
  expect(sameSize(rec, yt('a', { size: rec.size + 1 }))).toBe(false);
  expect(sameSize(rec, { id: 'a', fileDetails: {} })).toBe(false);
  expect(sameSize({ ...rec, size: undefined }, yt('a'))).toBe(false);
});

test('matching: exact size plus name, and never a guess', () => {
  const line = 'Original file: IMG_3968.MOV';
  const up = [yt('right', { description: line }), yt('bigger', { description: line, size: rec.size + 1 }), yt('other', { description: 'Original file: IMG_0001.MOV' })];
  expect([...matchUploads([['k', rec]], up, { channelId: 'UC' })]).toStrictEqual([['k', 'right']]);
  // Two videos match: not found.
  expect([...matchUploads([['k', rec]], [...up, yt('twin', { title: 'IMG_3968.MOV' })], { channelId: 'UC' })]).toStrictEqual([['k', null]]);
  // Nothing matches: not found.
  expect([...matchUploads([['k', rec]], [up[1], up[2]], { channelId: 'UC' })]).toStrictEqual([['k', null]]);
  // Another channel's video is never one of ours.
  expect([...matchUploads([['k', rec]], [{ ...up[0], snippet: { ...up[0].snippet, channelId: 'UCx' } }], { channelId: 'UC' })]).toStrictEqual([['k', null]]);
  // A video already linked to another record is not a candidate.
  expect([...matchUploads([['k', rec]], up, { channelId: 'UC', taken: new Set(['right']) })]).toStrictEqual([['k', null]]);
  // Two records that match one video: neither is linked.
  expect([...matchUploads([['k', rec], ['k2', { ...rec }]], up, { channelId: 'UC' })]).toStrictEqual([['k', null], ['k2', null]]);
});

test('what is looked for: forgotten links, and links last found over 30 days ago, never deleted ones', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const old = new Date(now - REFRESH_MS - 1000).toISOString();
  const young = new Date(now - 1000).toISOString();
  const records = new Map([
    ['forgot', { ...rec }],
    ['noid', { state: 'uploaded', size: 1, fileName: 'a' }],
    ['deleted', { ...rec, deletedAt: young }],
    ['old', { state: 'uploaded', id: 'x', channel: 'UC', at: old }],
    ['oldfound', { state: 'uploaded', id: 'y', channel: 'UC', at: old, foundAt: young }],
    ['young', { state: 'uploaded', id: 'z', channel: 'UC', at: young }],
    ['otherch', { state: 'uploaded', id: 'w', channel: 'UCx', at: old }],
    ['sending', { state: 'sending', at: old }],
  ]);
  expect(toFind(records, 'UC', now)).toStrictEqual({ again: ['forgot', 'noid'], refresh: ['old'] });
});

test('a re-linked record passes the gate only as any record would; a forgotten one never does', () => {
  const [[, forgotten]] = [...forgetYouTube(new Map([['k', { ...rec, forgotten: undefined, id: 'old', channel: 'UC', privacy: 'private' }]]))];
  expect(forgotten.id).toBe(undefined);
  const details = { size: rec.size, original: true, sharedAlbums: [], width: 1920, height: 1080 };
  const video = { ...yt('right', { description: 'Original file: IMG_3968.MOV' }), status: { uploadStatus: 'processed', privacyStatus: 'private' }, processingDetails: { processingStatus: 'succeeded' }, fileDetails: { fileSize: String(rec.size), videoStreams: [{ widthPixels: 1920, heightPixels: 1080 }] } };
  expect(unsafeReasons({ record: forgotten, details, video, channelId: 'UC' })).toStrictEqual(['no finished upload on record']);
  const back = relink(forgotten, 'right', 'UC', '2026-12-20T00:00:00Z');
  expect(back).toStrictEqual({ state: 'uploaded', size: rec.size, fileName: 'IMG_3968.MOV', sha256: SHA, at: rec.at, id: 'right', channel: 'UC', foundAt: '2026-12-20T00:00:00Z' });
  // The gate still does all of its checks; here they pass.
  expect(unsafeReasons({ record: back, details, video, channelId: 'UC' })).toStrictEqual([]);
});

test('a copy found again is judged by what YouTube says of it now, since the choice was forgotten (known gap, 0.15.0)', () => {
  const [[, forgotten]] = [...forgetYouTube(new Map([['k', { ...rec, forgotten: undefined, id: 'old', channel: 'UC', privacy: 'unlisted' }]]))];
  expect(forgotten.privacy).toBe(undefined); // the choice goes with the YouTube side
  const back = relink(forgotten, 'right', 'UC', '2026-12-20T00:00:00Z');
  const details = { size: rec.size, original: true, sharedAlbums: [], width: 1920, height: 1080 };
  const video = (privacyStatus) => ({ ...yt('right', { description: 'Original file: IMG_3968.MOV' }), status: { uploadStatus: 'processed', privacyStatus }, processingDetails: { processingStatus: 'succeeded' }, fileDetails: { fileSize: String(rec.size), videoStreams: [{ widthPixels: 1920, heightPixels: 1080 }] } });
  // Unlisted was held as "Not as you chose" before (chosen was taken as Private). Now it passes, as found.
  for (const s of ['private', 'unlisted', 'public']) {
    expect(visibility(back, video(s))).toStrictEqual({ chosen: s, actual: s, way: 'same', found: true });
    expect(unsafeReasons({ record: back, details, video: video(s), channelId: 'UC' })).toStrictEqual([]);
  }
  // No status from YouTube still blocks.
  expect(visibility(back, video(undefined)).way).toBe('unknown');
  expect(unsafeReasons({ record: back, details, video: video(undefined), channelId: 'UC' }).join()).toMatch(/privacy is unknown/);
  // One that kept its choice (found again within 25 days, never forgotten) is still held when less private.
  const kept = relink({ ...rec, forgotten: undefined, id: 'right', channel: 'UC', privacy: 'private' }, 'right', 'UC', '2026-12-20T00:00:00Z');
  expect(visibility(kept, video('unlisted')).way).toBe('less');
  expect(visibility(kept, video('unlisted')).found).toBe(undefined);
  // Never found again (no foundAt), no choice stored: from before the choice existed, so Private as before.
  expect(visibility({ state: 'uploaded', id: 'x', channel: 'UC' }, video('unlisted')).way).toBe('less');
});
