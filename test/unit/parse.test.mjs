// What this app reads from Google Photos' undocumented answers (lib/photos.js), and what it tells YouTube
// about a new upload (lib/youtube.js). Every field is checked before it is trusted, so the refusals are rows too.
import { test, expect } from 'vitest';
import { mediaKeyFromUrl, parseDetails, checkDownloadUrl, checkStreamUrl, parseItem, parseAlbumLinks } from '../../extension/lib/photos.js';
import { buildVideo, recordingDate } from '../../extension/lib/youtube.js';
import { StopError } from '../../extension/lib/transfer.js';

// ---- the video key in an address

const G = 'https://photos.google.com';
for (const [why, url, expected] of [
  ['a photo page', `${G}/photo/AF1QipAbc-_1`, 'AF1QipAbc-_1'],
  ['the trash of a second account', `${G}/u/1/trash/AF1QipAbc`, 'AF1QipAbc'],
  ['a video inside an album: the last key', `${G}/album/AF1QipAlbum/photo/AF1QipItem`, 'AF1QipItem'],
  ['the storage page', `${G}/quotamanagement/large/photo/AF1QipItem`, 'AF1QipItem'],
  ['an album alone is not a video', `${G}/album/AF1QipAlbum`, null],
  ['a shared album alone is not a video', `${G}/share/AF1QipAlbum/`, null],
  ['another host that starts the same', 'https://photos.google.com.evil.example/photo/AF1QipAbc', null],
  ['plain http', 'http://photos.google.com/photo/AF1QipAbc', null],
  ['a browser page', 'chrome://newtab', null],
  ['not an address', 'AF1QipAbc', null],
]) {
  test(`the video key in an address: ${why}`, () => {
    expect(mediaKeyFromUrl(url)).toBe(expected);
  });
}

// ---- one video's details

const K = 'AF1QipK';
/** Google Photos' details of one video, with `over` by field index. */
const item = (over = {}) => {
  const d = []; d[0] = K; d[2] = 'IMG_1.MOV'; d[3] = 1794819973000; d[4] = 3_600_000; d[5] = 100; d[6] = 3840; d[7] = 2160; d[30] = [1, 100, 2];
  return [Object.assign(d, over)];
};
const album = (key, title, shared, share = null) => [key, { 72930366: [null, title, null, 3, shared, share] }];

test('details: the name, date taken, offset, size and picture size are read', () => {
  expect(parseDetails(item(), K)).toMatchObject({ key: K, fileName: 'IMG_1.MOV', timestamp: 1794819973000, tzOffset: 3_600_000, size: 100, width: 3840, height: 2160 });
});

for (const [why, field30, expected] of [
  ['held in Original quality', [1, 100, 2], true],
  ['held in Storage saver', [1, 100, 1], false],
  ['quality not given', undefined, false],
]) {
  test(`details: Original quality, ${why}`, () => {
    expect(parseDetails(item({ 30: field30 }), K).original).toBe(expected);
  });
}

for (const [why, field11, expected] of [
  ['a content id', 'Q2xpcElkMDEyMzQ1Njc4OQ', 'Q2xpcElkMDEyMzQ1Njc4OQ'],
  ['too short to be one', 'abc', null],
  ['none', undefined, null],
]) {
  test(`details: the content id, ${why}`, () => {
    expect(parseDetails(item({ 11: field11 }), K).contentId).toBe(expected);
  });
}

const twoAlbums = { 19: [album('AF1QipA', 'Trip', true), album('AF1QipB', 'Mine', false)] };
test('details: the titles of its shared albums, not of the others', () => {
  expect(parseDetails(item(twoAlbums), K).sharedAlbums).toStrictEqual(['Trip']);
});
test('details: the keys of its shared albums, not of the others', () => {
  expect(parseDetails(item(twoAlbums), K).sharedKeys).toStrictEqual(['AF1QipA']);
});
test('details: in no album, the shared albums are an empty list', () => {
  expect(parseDetails(item(), K).sharedAlbums).toStrictEqual([]);
});

for (const [why, data, key, error] of [
  ['another item than the one asked for', item(), 'AF1QipOther', /different item/],
  ['no answer', null, K, /different item/],
  ['a size that is text', item({ 5: '100' }), K, /changed its response format/],
  ['a size of 0', item({ 5: 0 }), K, /changed its response format/],
  ['no file name', item({ 2: null }), K, /changed its response format/],
  ['an album that is not a key', item({ 19: [album('not-a-key', 'Trip', true)] }), K, /changed its response format/],
]) {
  test(`details are refused: ${why}`, () => {
    expect(() => parseDetails(data, key)).toThrow(error);
  });
}

test('details are refused with a stop when an album is not as expected: nothing else can be trusted', () => {
  expect(() => parseDetails(item({ 19: [['AF1QipA', {}]] }), K)).toThrow(StopError);
});

// ---- where a video is downloaded and previewed from

test('the download address is used as given on the known host', () => {
  expect(checkDownloadUrl('https://video-downloads.googleusercontent.com/x?a=1')).toBe('https://video-downloads.googleusercontent.com/x?a=1');
});

for (const [why, url, error] of [
  ['another host', 'https://evil.example/x', /Unexpected download host: evil.example/],
  ['plain http', 'http://video-downloads.googleusercontent.com/x', /Unexpected download host/],
  ['another port', 'https://video-downloads.googleusercontent.com:8443/x', /Unexpected download host/],
  ['no address', '', /Invalid URL/],
]) {
  test(`the download address is refused: ${why}`, () => {
    expect(() => checkDownloadUrl(url)).toThrow(error);
  });
}

for (const [why, url, expected] of [
  ['one of Google\'s video servers', 'https://rr3---sn-a.googlevideo.com/videoplayback?x=1', 'https://rr3---sn-a.googlevideo.com/videoplayback?x=1'],
  ['plain http', 'http://rr3.googlevideo.com/x', null],
  ['a host that only starts the same', 'https://googlevideo.com.evil.com/x', null],
  ['a host that only ends the same', 'https://evilgooglevideo.com/x', null],
  ['a user name in it', 'https://a@rr3.googlevideo.com/x', null],
  ['another port', 'https://rr3.googlevideo.com:8443/x', null],
  ['none', null, null],
  ['empty', '', null],
]) {
  test(`a preview plays only from Google's video servers: ${why}`, () => {
    expect(checkStreamUrl(url)).toBe(expected);
  });
}

// ---- the picture and length of one video

const THUMB = 'https://photos.fife.usercontent.google.com/pw/abc';
const tile = (k, t = THUMB) => [[k, [t, 1, 2], 1, 'c', 2, { 76647426: [19498] }]];
for (const [why, data, expected] of [
  ['the one asked for', tile('AF1QipA'), { thumb: THUMB, duration: 19498 }],
  ['another one: nothing', tile('AF1QipB'), null],
  ['no answer: nothing', null, null],
  ['a picture from another host: no picture', tile('AF1QipA', 'https://evil.example/x'), { thumb: null, duration: 19498 }],
  ['no length given: no length', [['AF1QipA', [THUMB], {}]], { thumb: THUMB, duration: undefined }],
]) {
  test(`picture and length: ${why}`, () => {
    expect(parseItem(data, 'AF1QipA')).toStrictEqual(expected);
  });
}

// ---- shared-album links, from the album list

const AK = 'AbCdEf_0123456789-xyz';
for (const [why, entry, expected] of [
  ['an own shared album: /share/<key>?key=<share key>', ['AF1QipOwn', ['thumb'], 1, 2, 3, 4, ['me'], { 72930366: [null, 'Trip', null, 12, true, AK] }], [['AF1QipOwn', `https://photos.google.com/share/AF1QipOwn?key=${AK}`]]],
  ['one joined from someone else', album('AF1QipJoined', 'Theirs', true, `${AK}J`), [['AF1QipJoined', `https://photos.google.com/share/AF1QipJoined?key=${AK}J`]]],
  ['shared with no share key: no link', album('AF1QipNoKey', 'No key', true, null), []],
  ['not shared: no link', album('AF1QipPrivate', 'Mine', false, AK), []],
  ['a share key that is not one: no link', album('AF1QipOdd', 'Odd', true, 'bad key!'), []],
  ['a share key with something after it: no link', album('AF1QipTail', 'Tail', true, `${AK}!`), []],
  ['a share key that is too short: no link', album('AF1QipShort', 'Short', true, 'abc'), []],
  ['an album that is not a key: no link', ['not-a-key', { 72930366: [null, 'x', null, 1, true, AK] }], []],
]) {
  test(`shared-album links: ${why}`, () => {
    expect([...parseAlbumLinks([[entry]]).links]).toStrictEqual(expected);
  });
}

for (const [why, data, expected] of [
  ['a next page', [[], 'page2'], 'page2'],
  ['no next page', [[]], null],
  ['an empty next page', [[], ''], null],
]) {
  test(`shared-album links: ${why}`, () => {
    expect(parseAlbumLinks(data).next).toBe(expected);
  });
}

test('shared-album links: a list that is not a list stops', () => {
  expect(() => parseAlbumLinks([{}])).toThrow(StopError);
});

// ---- what YouTube is told about a new upload

const NOV16 = new Date(2026, 10, 16, 12).getTime(); // midday here: the same day in every time zone
const base = { fileName: 'IMG_4012.MOV', timestamp: NOV16, privacy: 'private', madeForKids: false };

for (const [why, meta, expected] of [
  ['no choice made: the date taken', null, '16 Nov 2026'],
  ['the title chosen at Move, cleaned', { title: 'Cabin <weekend>, 2 Nov 2026', text: '' }, 'Cabin weekend, 2 Nov 2026'],
  ['an empty title chosen: the file name without its ending', { title: '', text: '' }, 'IMG_4012'],
  ['a long title chosen: cut to 100', { title: 'x'.repeat(140) }, 'x'.repeat(100)],
]) {
  test(`upload title: ${why}`, () => {
    expect(buildVideo({ ...base, meta }).snippet.title).toBe(expected);
  });
}

for (const [why, fileName, meta, expected] of [
  ['no choice made: only the original file line, cleaned', 'a<b>.MOV', null, 'Original file: ab.MOV'],
  ['the text chosen at Move, then the line', 'IMG_4012.MOV', { title: 'x', text: 'Filmed by Dana.' }, 'Filmed by Dana.\n\nOriginal file: IMG_4012.MOV'],
]) {
  test(`upload description: ${why}`, () => {
    expect(buildVideo({ ...base, fileName, meta }).snippet.description).toBe(expected);
  });
}

for (const [privacy, madeForKids] of [['private', false], ['unlisted', false], ['public', true]]) {
  test(`upload: who can watch (${privacy}) and made for kids (${madeForKids}) are sent as chosen`, () => {
    expect(buildVideo({ ...base, privacy, madeForKids, meta: { title: 'Cabin' } }).status).toStrictEqual({ privacyStatus: privacy, selfDeclaredMadeForKids: madeForKids });
  });
}

test('upload: the recording date is sent in the time where it was filmed', () => {
  const v = buildVideo({ ...base, timestamp: Date.parse('2026-11-15T22:30:00Z'), tzOffset: 7_200_000 });
  expect(v.recordingDetails).toStrictEqual({ recordingDate: '2026-11-16T00:30:00.000Z' });
});

test('upload: with no date taken, no recording date is sent', () => {
  expect(buildVideo({ ...base, timestamp: undefined })).not.toHaveProperty('recordingDetails');
});

// YouTube keeps only the day. Only a plausible offset is used: whole quarter hours, at most 14 hours.
const T = Date.parse('2026-11-15T22:30:00Z');
for (const [why, timestamp, offset, expected] of [
  ['00:30 on the 16th at UTC+2', T, 7_200_000, '2026-11-16T00:30:00.000Z'],
  ['22:00 on the 15th at UTC-5', Date.parse('2026-11-16T03:00:00Z'), -18_000_000, '2026-11-15T22:00:00.000Z'],
  ['UTC+5:45, a quarter hour', T, 20_700_000, '2026-11-16T04:15:00.000Z'],
  ['UTC+14, the most there is', T, 50_400_000, '2026-11-16T12:30:00.000Z'],
  ['UTC-14', T, -50_400_000, '2026-11-15T08:30:00.000Z'],
  ['over 14 hours: ignored', T, 51_300_000, '2026-11-15T22:30:00.000Z'],
  ['99 hours: ignored', T, 99 * 3_600_000, '2026-11-15T22:30:00.000Z'],
  ['seconds, not a quarter hour: ignored', T, 7200, '2026-11-15T22:30:00.000Z'],
  ['text: ignored', T, '7200000', '2026-11-15T22:30:00.000Z'],
  ['none: UTC', T, undefined, '2026-11-15T22:30:00.000Z'],
  ['null: UTC', T, null, '2026-11-15T22:30:00.000Z'],
]) {
  test(`recording date: ${why}`, () => {
    expect(recordingDate(timestamp, offset)).toBe(expected);
  });
}
