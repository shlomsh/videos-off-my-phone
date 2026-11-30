// The rules that decide whether a moved video may leave Google Photos (lib/gate.js), and what the app repeats of
// YouTube's own answer. Each case names the one fact that is off and the exact reason the rules give for it.
import { test, expect } from 'vitest';
import { unsafeReasons, confirmation, visibility, chosenVis, visName, visWho, VIS } from '../../extension/lib/gate.js';

const SHA = 'a'.repeat(64);
/**
 * A moved video that passes every check: what this app recorded, what Google Photos and YouTube say now.
 * It is a portrait clip (2160 × 3840 in Google Photos) that YouTube reports turned on its side (3840 × 2160).
 */
const good = () => ({
  channelId: 'ch',
  record: { state: 'uploaded', id: 'v1', sha256: SHA, size: 100, channel: 'ch', privacy: 'private' },
  details: { key: 'AF1QipA', size: 100, width: 2160, height: 3840, original: true, sharedAlbums: [] },
  video: {
    id: 'v1', snippet: { channelId: 'ch' }, status: { uploadStatus: 'processed', privacyStatus: 'private' },
    processingDetails: { processingStatus: 'succeeded' },
    fileDetails: { fileSize: '100', videoStreams: [{ widthPixels: 3840, heightPixels: 2160 }] },
  },
});
/** `good()` with one change made by `change`. */
const changed = (change) => { const g = good(); change(g); return g; };

// ---- unsafeReasons: each check, on its own

test('a video that passes every check has no reasons against it', () => {
  expect(unsafeReasons(good())).toStrictEqual([]);
});

for (const [what, change, reasons] of [
  ['no record', (g) => { g.record = null; }, ['no finished upload on record']],
  ['a record still sending', (g) => { g.record.state = 'sending'; }, ['no finished upload on record']],
  ['a record with no YouTube id', (g) => { delete g.record.id; }, ['no finished upload on record']],
  ['YouTube not listing it', (g) => { g.video = undefined; }, ['not found on YouTube']],
  ['YouTube answering about another video', (g) => { g.video.id = 'v2'; }, ['not found on YouTube']],
  ['Google Photos not finding it', (g) => { g.details = null; }, ['not found in Google Photos']],
  ['no hash', (g) => { g.record.sha256 = null; }, ['the upload was interrupted, so its bytes were not fully checked']],
  ['a hash one character short', (g) => { g.record.sha256 = 'a'.repeat(63); }, ['the upload was interrupted, so its bytes were not fully checked']],
  ['a hash in capitals', (g) => { g.record.sha256 = 'A'.repeat(64); }, ['the upload was interrupted, so its bytes were not fully checked']],
  ['a record from another channel', (g) => { g.record.channel = 'x'; }, ['not on the signed-in channel']],
  ['YouTube placing it on another channel', (g) => { g.video.snippet.channelId = 'x'; }, ['not on the signed-in channel']],
  ['no channel signed in', (g) => { g.channelId = undefined; }, ['not on the signed-in channel']],
  ['Google Photos not holding the Original', (g) => { g.details.original = false; }, ['not Original quality in Google Photos']],
  ['a record with no size', (g) => { g.record.size = 0; }, ['the Google Photos file changed since the upload']],
  ['no size on any side', (g) => { g.record.size = 0; g.details.size = 0; g.video.fileDetails.fileSize = '0'; }, ['the Google Photos file changed since the upload']],
  ['Google Photos listing another size', (g) => { g.details.size = 101; }, ['the Google Photos file changed since the upload', 'size at YouTube not confirmed']],
  ['albums not known', (g) => { delete g.details.sharedAlbums; }, ['shared albums unknown']],
  ['a shared album', (g) => { g.details.sharedAlbums = ['Trip']; }, ['in a shared album (Trip)']],
  ['two shared albums', (g) => { g.details.sharedAlbums = ['Trip', 'Ski']; }, ['in a shared album (Trip, Ski)']],
  ['a shared album and a yes given as "yes"', (g) => { g.details.sharedAlbums = ['Trip']; g.sharedOk = 'yes'; }, ['in a shared album (Trip)']],
  ['a shared album and a yes given as 1', (g) => { g.details.sharedAlbums = ['Trip']; g.sharedOk = 1; }, ['in a shared album (Trip)']],
  ['YouTube still processing', (g) => { g.video.processingDetails.processingStatus = 'processing'; }, ['YouTube is still processing']],
  ['YouTube only saying uploaded', (g) => { g.video.status.uploadStatus = 'uploaded'; }, ['YouTube is still processing']],
  ['no processing details', (g) => { delete g.video.processingDetails; }, ['YouTube is still processing']],
  ['YouTube rejecting it', (g) => { g.video.status.uploadStatus = 'rejected'; g.video.status.rejectionReason = 'duplicate'; }, ['YouTube says rejected: duplicate']],
  ['YouTube failing it', (g) => { g.video.status.uploadStatus = 'failed'; g.video.status.failureReason = 'codec'; }, ['YouTube says failed: codec']],
  ['YouTube deleting it, with no reason', (g) => { g.video.status.uploadStatus = 'deleted'; }, ['YouTube says deleted: no reason given']],
  ['no status at all', (g) => { delete g.video.status; }, ['YouTube is still processing', 'privacy is unknown, not private']],
  ['no file details', (g) => { delete g.video.fileDetails; }, ['size at YouTube not confirmed', 'resolution at YouTube not confirmed']],
  ['YouTube holding fewer bytes', (g) => { g.video.fileDetails.fileSize = '99'; }, ['size at YouTube not confirmed']],
  ['no size from YouTube', (g) => { delete g.video.fileDetails.fileSize; }, ['size at YouTube not confirmed']],
  ['no picture from YouTube', (g) => { g.video.fileDetails.videoStreams = []; }, ['resolution at YouTube not confirmed']],
  ['a smaller picture on YouTube', (g) => { g.video.fileDetails.videoStreams[0] = { widthPixels: 1920, heightPixels: 1080 }; }, ['resolution at YouTube not confirmed']],
  ['no picture width from Google Photos', (g) => { delete g.details.width; }, ['resolution at YouTube not confirmed']],
  ['another picture height in Google Photos', (g) => { g.details.height = 3841; }, ['resolution at YouTube not confirmed']],
]) {
  test(`held back by ${what}`, () => {
    expect(unsafeReasons(changed(change))).toStrictEqual(reasons);
  });
}

test('a shared album passes after a yes that is exactly true', () => {
  expect(unsafeReasons(changed((g) => { g.details.sharedAlbums = ['Trip']; g.sharedOk = true; }))).toStrictEqual([]);
});

test('a portrait clip that YouTube reports the same way up passes too', () => {
  expect(unsafeReasons(changed((g) => { g.video.fileDetails.videoStreams[0] = { widthPixels: 2160, heightPixels: 3840 }; }))).toStrictEqual([]);
});

// ---- who may watch it: as private as chosen, or more, passes

for (const [chosen, actual, verdict, reasons] of [
  ['private', 'private', 'passes', []],
  ['private', 'unlisted', 'held back', ['privacy is unlisted, not private']],
  ['private', 'public', 'held back', ['privacy is public, not private']],
  ['unlisted', 'private', 'passes', []],
  ['unlisted', 'unlisted', 'passes', []],
  ['unlisted', 'public', 'held back', ['privacy is public, not unlisted']],
  ['public', 'private', 'passes', []],
  ['public', 'unlisted', 'passes', []],
  ['public', 'public', 'passes', []],
]) {
  test(`chosen ${chosen}, ${actual} on YouTube: ${verdict}`, () => {
    expect(unsafeReasons(changed((g) => { g.record.privacy = chosen; g.video.status.privacyStatus = actual; }))).toStrictEqual(reasons);
  });
}

for (const [odd, chosen, reasons] of [
  [undefined, 'private', ['privacy is unknown, not private']],
  ['', 'unlisted', ['privacy is unknown, not unlisted']],
  ['Private', 'private', ['privacy is unknown, not private']],
  ['secret', 'public', ['privacy is unknown, not public']],
]) {
  test(`held back when YouTube says ${JSON.stringify(odd)} about who may watch (chosen ${chosen})`, () => {
    expect(unsafeReasons(changed((g) => { g.record.privacy = chosen; g.video.status.privacyStatus = odd; }))).toStrictEqual(reasons);
  });
}

for (const [actual, reasons] of [['private', []], ['unlisted', ['privacy is unlisted, not private']]]) {
  test(`an upload from before the choice existed counts as Private (${actual} on YouTube)`, () => {
    expect(unsafeReasons(changed((g) => { delete g.record.privacy; g.video.status.privacyStatus = actual; }))).toStrictEqual(reasons);
  });
}

// ---- visibility: by direction, and never written back

for (const [chosen, actual, way] of [
  ['private', 'private', 'same'], ['private', 'unlisted', 'less'], ['private', 'public', 'less'],
  ['unlisted', 'private', 'more'], ['unlisted', 'unlisted', 'same'], ['unlisted', 'public', 'less'],
  ['public', 'private', 'more'], ['public', 'unlisted', 'more'], ['public', 'public', 'same'],
]) {
  test(`chosen ${chosen}, ${actual} on YouTube is ${way} private, and the choice is left as it was`, () => {
    const record = Object.freeze({ state: 'uploaded', id: 'v1', privacy: chosen });
    expect(visibility(record, { status: { privacyStatus: actual } })).toStrictEqual({ chosen, actual, way });
  });
}

for (const odd of [undefined, null, '', 'Private', 'PUBLIC', 'unlisted ', 'constructor', 'toString', 1, {}, ['private']]) {
  test(`YouTube saying ${JSON.stringify(odd)} is not known`, () => {
    expect(visibility({ privacy: 'unlisted' }, { status: { privacyStatus: odd } })).toStrictEqual({ chosen: 'unlisted', actual: null, way: 'unknown' });
  });
}

for (const video of [undefined, {}, { status: {} }]) {
  test(`no answer from YouTube (${JSON.stringify(video)}) is not known`, () => {
    expect(visibility({ privacy: 'public' }, video)).toStrictEqual({ chosen: 'public', actual: null, way: 'unknown' });
  });
}

for (const record of [{ state: 'uploaded' }, { privacy: undefined }, { privacy: 'Public' }, { privacy: 'constructor' }, { privacy: 2 }, null, undefined]) {
  test(`a choice that cannot be read (${JSON.stringify(record)}) counts as Private`, () => {
    expect(chosenVis(record)).toBe('private');
  });
}

test('the three choices, from most to least private, with their names and who can watch', () => {
  expect(VIS.map((v) => [v, visName(v), visWho(v)])).toStrictEqual([
    ['private', 'Private', 'Only you'],
    ['unlisted', 'Unlisted', 'Anyone with the link'],
    ['public', 'Public', 'Anyone'],
  ]);
});

for (const odd of ['x', undefined, 'Private']) {
  test(`no name for ${JSON.stringify(odd)}`, () => {
    expect([visName(odd), visWho(odd)]).toStrictEqual([null, null]);
  });
}

// ---- confirmation: only what YouTube reports

for (const [what, change, said] of [
  ['every check passed', () => {}, { mark: '✓', level: 'good', text: 'YouTube received all 100 bytes · Private · 3840×2160 · processing finished.' }],
  ['the frame rate is known', (g) => { g.video.fileDetails.videoStreams[0].frameRateFps = 29.97; }, { mark: '✓', level: 'good', text: 'YouTube received all 100 bytes · Private · 3840×2160 at 30 fps · processing finished.' }],
  ['YouTube made it more private than chosen', (g) => { g.record.privacy = 'unlisted'; }, { mark: '✓', level: 'good', text: 'YouTube received all 100 bytes · Private · 3840×2160 · processing finished.' }],
  ['it is still processing', (g) => { g.video.processingDetails.processingStatus = 'processing'; }, { mark: '…', level: 'wait', text: 'YouTube received all 100 bytes · Private · 3840×2160 · still processing.' }],
  ['no size or picture is reported yet', (g) => { delete g.video.fileDetails; }, { mark: '…', level: 'wait', text: 'size not reported yet · Private · still processing.' }],
  ['YouTube does not list it', (g) => { g.video = undefined; }, { mark: '✗', level: 'bad', text: 'YouTube does not list this video. Do not delete the original.' }],
  ['YouTube holds fewer bytes', (g) => { g.video.fileDetails.fileSize = '99'; }, { mark: '✗', level: 'bad', text: 'YouTube received 99 of 100 bytes.' }],
  ['YouTube holds a big number of bytes', (g) => { g.video.fileDetails.fileSize = '1234567'; }, { mark: '✗', level: 'bad', text: 'YouTube received 1,234,567 of 100 bytes.' }],
  ['it is less private than chosen', (g) => { g.video.status.privacyStatus = 'public'; }, { mark: '✗', level: 'bad', text: 'It is Public on YouTube, but you chose Private.' }],
  ['YouTube does not say who can watch', (g) => { delete g.video.status.privacyStatus; }, { mark: '✗', level: 'bad', text: 'YouTube did not say who can watch it.' }],
  ['YouTube rejected it', (g) => { Object.assign(g.video.status, { uploadStatus: 'rejected', rejectionReason: 'duplicate' }); }, { mark: '✗', level: 'bad', text: 'YouTube says rejected (duplicate).' }],
  ['YouTube deleted it, with no reason', (g) => { g.video.status.uploadStatus = 'deleted'; }, { mark: '✗', level: 'bad', text: 'YouTube says deleted.' }],
  ['it is on another channel', (g) => { g.video.snippet.channelId = 'other'; }, { mark: '✗', level: 'bad', text: 'on another channel.' }],
  ['two things are wrong', (g) => { Object.assign(g.video.status, { uploadStatus: 'rejected', rejectionReason: 'duplicate', privacyStatus: 'public' }); }, { mark: '✗', level: 'bad', text: 'YouTube says rejected (duplicate); It is Public on YouTube, but you chose Private.' }],
]) {
  test(`confirmation when ${what}`, () => {
    const g = changed(change);
    expect(confirmation(g.record, g.video, 'ch')).toStrictEqual(said);
  });
}

test('confirmation does not judge the channel when none is signed in', () => {
  const g = changed((x) => { x.video.snippet.channelId = 'other'; });
  expect(confirmation(g.record, g.video, null).level).toBe('good');
});
