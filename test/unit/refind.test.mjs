// Finding a moved video on the channel again (lib/refind.js), after a new sign-in and every 25 days.
// It links a record only to a video it matched exactly, and a re-linked record still meets every check
// of the delete gate (lib/gate.js).
import { test, expect } from 'vitest';
import { originalOf, sameName, sameSize, matchUploads, toFind, relink } from '../../extension/lib/refind.js';
import { forgetYouTube } from '../../extension/lib/records.js';
import { unsafeReasons, visibility } from '../../extension/lib/gate.js';

const SHA = 'a'.repeat(64);
const SIZE = 2_020_000_000;
const rec = { state: 'uploaded', size: SIZE, fileName: 'IMG_3968.MOV', sha256: SHA, at: '2026-11-01T10:00:00Z', forgotten: true };
/** A video on the channel as YouTube lists it. */
const yt = (id, o = {}) => ({
  id, snippet: { channelId: o.channel ?? 'UC', title: o.title ?? '2 Nov 2026', description: o.description ?? '' },
  fileDetails: { fileSize: String(o.size ?? SIZE), ...(o.fileName !== undefined && { fileName: o.fileName }) },
});
const LINE = 'Original file: IMG_3968.MOV';

// ---- the name: fileDetails.fileName, then the "Original file:" line, then the title

for (const [why, record, video, expected] of [
  ['fileDetails.fileName is the name', rec, { fileName: 'IMG_3968.MOV' }, true],
  ['fileDetails.fileName is enough, whatever the title and text say', rec, { fileName: 'IMG_3968.MOV', title: 'Cabin weekend', description: 'Filmed by Dana.' }, true],
  ['no fileDetails.fileName: the line after the text', rec, { description: `Filmed by Dana.\n\n${LINE}` }, true],
  ['an empty fileDetails.fileName: the line', rec, { fileName: '', description: LINE }, true],
  ['words before the line: not the line', rec, { description: `See ${LINE}` }, false],
  ['a line someone changed: not the line', rec, { description: 'Original file: IMG_3968.mov' }, false],
  ['neither: the title, as uploads from before v50 have the file name as their title', rec, { title: 'IMG_3968.MOV' }, true],
  ['a title from before v50 had "<" and ">" stripped', { ...rec, fileName: 'a<b>.MOV' }, { title: 'ab.MOV' }, true],
  ['a title from before v50 was cut to 100 characters', { ...rec, fileName: `${'x'.repeat(120)}.MOV` }, { title: 'x'.repeat(100) }, true],
  ['a title from before v50 was cleaned, then cut', { ...rec, fileName: `<${'x'.repeat(120)}.MOV` }, { title: 'x'.repeat(100) }, true],
  ['a title without the ending is not the name', rec, { title: 'IMG_3968' }, false],
  ['a title of its own is not the name', rec, { title: 'Cabin weekend' }, false],
  // YouTube may fill fileDetails.fileName with something of its own for API uploads; that must not hide the line.
  ['a different fileDetails.fileName falls through to the line', rec, { fileName: 'videoplayback', description: LINE }, true],
  ['a different fileDetails.fileName falls through to the title', rec, { fileName: 'videoplayback', title: 'IMG_3968.MOV' }, true],
  ['a different fileDetails.fileName and nothing else', rec, { fileName: 'videoplayback' }, false],
  // A title of "Video" is what a nameless file got before v50; it must not match a record with no name.
  ['a record with no name matches nothing', { ...rec, fileName: '' }, { title: 'Video' }, false],
]) {
  test(`same name: ${why}`, () => {
    expect(sameName(record, yt('a', video))).toBe(expected);
  });
}

for (const [why, description, expected] of [
  ['the last line counts; spaces at its end do not', `Original file: OTHER.MOV\nmore\n\n${LINE}  `, 'IMG_3968.MOV'],
  ['no line', 'Filmed by Dana.', ''],
  ['no description', undefined, ''],
]) {
  test(`the "Original file:" line: ${why}`, () => {
    expect(originalOf(description)).toBe(expected);
  });
}

for (const [why, record, video, expected] of [
  ['the same bytes', rec, yt('a'), true],
  ['one byte more', rec, yt('a', { size: SIZE + 1 }), false],
  ['YouTube gives no size', rec, { id: 'a', fileDetails: {} }, false],
  ['the record has no size', { ...rec, size: undefined }, yt('a'), false],
  ['a size of 0 is no size', { ...rec, size: 0 }, yt('a', { size: 0 }), false],
]) {
  test(`same size, exactly: ${why}`, () => {
    expect(sameSize(record, video)).toBe(expected);
  });
}

// ---- matching: exact size plus name, and never a guess

const right = yt('right', { description: LINE });
const bigger = yt('bigger', { description: LINE, size: SIZE + 1 });
const other = yt('other', { description: 'Original file: IMG_0001.MOV' });
for (const [why, wanted, uploads, opts, expected] of [
  ['one video of the same size and name', [['k', rec]], [right, bigger, other], {}, [['k', 'right']]],
  ['two videos match: not found', [['k', rec]], [right, bigger, other, yt('twin', { title: 'IMG_3968.MOV' })], {}, [['k', null]]],
  ['nothing matches: not found', [['k', rec]], [bigger, other], {}, [['k', null]]],
  ['another channel\'s video is never one of ours', [['k', rec]], [yt('right', { description: LINE, channel: 'UCx' })], {}, [['k', null]]],
  ['a video already linked to another record is not a candidate', [['k', rec]], [right, bigger, other], { taken: new Set(['right']) }, [['k', null]]],
  ['two records match one video: neither is linked', [['k', rec], ['k2', { ...rec }]], [right], {}, [['k', null], ['k2', null]]],
]) {
  test(`matching: ${why}`, () => {
    expect([...matchUploads(wanted, uploads, { channelId: 'UC', ...opts })]).toStrictEqual(expected);
  });
}

// ---- what is looked for: forgotten links, and links last read over 25 days ago

const NOW = Date.parse('2026-12-20T00:00:00Z');
const DAYS25 = '2026-11-25T00:00:00.000Z'; // exactly 25 days before NOW
const OVER25 = '2026-11-24T23:59:59.000Z'; // one second more
const RECENT = '2026-12-19T00:00:00.000Z';
const linked = (o) => ({ state: 'uploaded', id: 'y', channel: 'UC', ...o });
for (const [why, record, expected] of [
  ['a forgotten link is looked for again', { ...rec }, { again: ['k'], refresh: [] }],
  ['an upload with no video id is looked for again', { state: 'uploaded', size: 1, fileName: 'a' }, { again: ['k'], refresh: [] }],
  ['a forgotten one deleted here is not looked for', { ...rec, deletedAt: RECENT }, { again: [], refresh: [] }],
  ['a linked one deleted here is not read again', linked({ at: OVER25, deletedAt: RECENT }), { again: [], refresh: [] }],
  ['a link sent over 25 days ago is read again', linked({ at: OVER25 }), { again: [], refresh: ['k'] }],
  ['a link sent exactly 25 days ago is not read yet', linked({ at: DAYS25 }), { again: [], refresh: [] }],
  ['a link found within 25 days is not read again, however old the upload', linked({ at: OVER25, foundAt: RECENT }), { again: [], refresh: [] }],
  ['a link found over 25 days ago is read again', linked({ at: '2026-10-01T00:00:00Z', foundAt: OVER25 }), { again: [], refresh: ['k'] }],
  ['a link on another channel is not read on this one', linked({ channel: 'UCx', at: OVER25 }), { again: [], refresh: [] }],
  ['an upload still being sent is not looked for', { state: 'sending', at: OVER25 }, { again: [], refresh: [] }],
  ['an upload YouTube could not say about is not looked for', { state: 'uncertain', forgotten: true, at: OVER25 }, { again: [], refresh: [] }],
]) {
  test(`what is looked for: ${why}`, () => {
    expect(toFind(new Map([['k', record]]), 'UC', NOW)).toStrictEqual(expected);
  });
}

// ---- found again

const FOUND = '2026-12-20T00:00:00Z';
test('found again: the record is linked to the video, on this channel, found now; nothing else changes', () => {
  expect(relink(rec, 'right', 'UC', FOUND)).toStrictEqual({ state: 'uploaded', size: SIZE, fileName: 'IMG_3968.MOV', sha256: SHA, at: rec.at, id: 'right', channel: 'UC', foundAt: FOUND });
});

// What the delete gate is given for a copy that passes every other check.
const details = { size: SIZE, original: true, sharedAlbums: [], width: 1920, height: 1080 };
const onYouTube = (privacyStatus) => ({
  ...yt('right', { description: LINE }), status: { uploadStatus: 'processed', privacyStatus }, processingDetails: { processingStatus: 'succeeded' },
  fileDetails: { fileSize: String(SIZE), videoStreams: [{ widthPixels: 1920, heightPixels: 1080 }] },
});
/** A record after Remove access or the 30-day rule: its YouTube side, and the choice made at Move, are gone. */
const [[, forgotten]] = [...forgetYouTube(new Map([['k', { ...rec, forgotten: undefined, id: 'old', channel: 'UC', privacy: 'unlisted' }]]))];
const back = relink(forgotten, 'right', 'UC', FOUND);

test('a forgotten record never passes the delete gate', () => {
  expect(unsafeReasons({ record: forgotten, details, video: onYouTube('private'), channelId: 'UC' })).toStrictEqual(['no finished upload on record']);
});

// The choice was forgotten, so a copy found again is judged by what YouTube says of it now (known gap, 0.15.0).
// Unlisted was held as "Not as you chose" before (the choice was taken as Private). Now it passes, as found.
for (const status of ['private', 'unlisted', 'public']) {
  test(`found again and ${status} on YouTube: taken as it is`, () => {
    expect(visibility(back, onYouTube(status))).toStrictEqual({ chosen: status, actual: status, way: 'same', found: true });
  });
  test(`found again and ${status} on YouTube: passes the delete gate`, () => {
    expect(unsafeReasons({ record: back, details, video: onYouTube(status), channelId: 'UC' })).toStrictEqual([]);
  });
}

test('found again with no status from YouTube: unknown', () => {
  expect(visibility(back, onYouTube(undefined))).toStrictEqual({ chosen: null, actual: null, way: 'unknown', found: true });
});

test('found again with no status from YouTube: held, for that reason alone', () => {
  expect(unsafeReasons({ record: back, details, video: onYouTube(undefined), channelId: 'UC' })).toStrictEqual([expect.stringMatching(/^privacy is unknown/)]);
});

for (const [why, record, expected] of [
  // Found again within 25 days, never forgotten: the choice was kept.
  ['one that kept its choice is held when less private', relink({ ...rec, forgotten: undefined, id: 'right', channel: 'UC', privacy: 'private' }, 'right', 'UC', FOUND), { chosen: 'private', actual: 'unlisted', way: 'less' }],
  // Never found again, no choice stored: from before the choice existed, so Private, as before.
  ['one from before the choice existed is taken as Private', { state: 'uploaded', id: 'right', channel: 'UC' }, { chosen: 'private', actual: 'unlisted', way: 'less' }],
]) {
  test(`unlisted on YouTube: ${why}`, () => {
    expect(visibility(record, onYouTube('unlisted'))).toStrictEqual(expected);
  });
}
