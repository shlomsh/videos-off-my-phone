import { test, expect } from 'vitest';
import { mediaKeyFromUrl, parseDetails, checkDownloadUrl, checkStreamUrl, parseItem, parseAlbumLinks } from '../../extension/lib/photos.js';
import { buildVideo, recordingDate } from '../../extension/lib/youtube.js';
import { takenDay } from '../../extension/lib/meta.js';

test('finds the video key in Google Photos addresses', () => {
  const g = 'https://photos.google.com';
  expect(mediaKeyFromUrl(`${g}/photo/AF1QipAbc-_1`)).toBe('AF1QipAbc-_1');
  expect(mediaKeyFromUrl(`${g}/u/1/trash/AF1QipAbc`)).toBe('AF1QipAbc');
  expect(mediaKeyFromUrl(`${g}/album/AF1QipAlbum/photo/AF1QipItem`)).toBe('AF1QipItem');
  expect(mediaKeyFromUrl(`${g}/quotamanagement/large/photo/AF1QipItem`)).toBe('AF1QipItem');
  expect(mediaKeyFromUrl(`${g}/album/AF1QipAlbum`)).toBe(null);
  expect(mediaKeyFromUrl('https://photos.google.com.evil.example/photo/AF1QipAbc')).toBe(null);
  expect(mediaKeyFromUrl('chrome://newtab')).toBe(null);
});

const item = (over = {}) => {
  const d = []; d[0] = 'AF1QipK'; d[2] = 'IMG_1.MOV'; d[3] = 1794819973000; d[5] = 100; d[6] = 3840; d[7] = 2160; d[30] = [1, 100, 2];
  return [Object.assign(d, over)];
};
test('reads details and stops if the format changes', () => {
  expect(parseDetails(item(), 'AF1QipK').original).toBe(true);
  expect(parseDetails(item({ 30: [1, 100, 1] }), 'AF1QipK').original).toBe(false);
  expect(parseDetails(item({ 19: [['AF1QipA', { 72930366: [null, 'Trip', null, 3, true] }], ['AF1QipB', { 72930366: [null, 'Mine', null, 3, false] }]] }), 'AF1QipK').sharedAlbums).toStrictEqual(['Trip']);
  expect(() => parseDetails(item(), 'AF1QipOther')).toThrow(/different item/);
  expect(() => parseDetails(item({ 5: '100' }), 'AF1QipK')).toThrow(/format/);
  expect(() => parseDetails(null, 'AF1QipK')).toThrow();
});

test('only accepts the known download host', () => {
  expect(checkDownloadUrl('https://video-downloads.googleusercontent.com/x')).toBeTruthy();
  for (const u of ['https://evil.example/x', 'http://video-downloads.googleusercontent.com/x', '']) expect(() => checkDownloadUrl(u)).toThrow();
});

test('builds private metadata with the recording date', () => {
  const v = buildVideo({ fileName: 'a<b>.MOV', timestamp: 1794819973000, privacy: 'private', madeForKids: false });
  // No choice made: the title is the date taken, and the description is the original file line.
  expect(v.snippet.title).toBe(takenDay(1794819973000));
  expect(v.snippet.description).toBe('Original file: ab.MOV');
  expect(v.status).toStrictEqual({ privacyStatus: 'private', selfDeclaredMadeForKids: false });
  expect(v.recordingDetails.recordingDate).toBe('2026-11-16T09:06:13.000Z');
});

test('keeps the local day of a video filmed just after midnight', () => {
  const t = Date.parse('2026-11-15T22:30:00Z'); // 00:30 on the 16th at UTC+2
  expect(recordingDate(t, 7200_000).slice(0, 10)).toBe('2026-11-16');
  expect(recordingDate(Date.parse('2026-11-16T03:00:00Z'), -5 * 3600_000).slice(0, 10)).toBe('2026-11-15');
  for (const bad of [undefined, null, 7200, '7200000', 99 * 3600_000]) expect(recordingDate(t, bad).slice(0, 10)).toBe('2026-11-15');
  const v = buildVideo({ fileName: 'a', timestamp: t, tzOffset: 7200_000, privacy: 'private', madeForKids: false });
  expect(v.recordingDetails.recordingDate.slice(0, 10)).toBe('2026-11-16');
});

test('sends the title and description chosen at Move, cleaned, with the original file line', () => {
  const v = buildVideo({ fileName: 'IMG_4012.MOV', timestamp: 1794819973000, privacy: 'unlisted', madeForKids: false, meta: { title: 'Cabin <weekend>, 2 Nov 2026', text: 'Filmed by Dana.' } });
  expect(v.snippet.title).toBe('Cabin weekend, 2 Nov 2026');
  expect(v.snippet.description).toBe('Filmed by Dana.\n\nOriginal file: IMG_4012.MOV');
  expect(v.status.privacyStatus).toBe('unlisted'); // the who-can-watch choice is untouched
  expect(buildVideo({ fileName: 'IMG_4012.MOV', privacy: 'private', madeForKids: false, meta: { title: '', text: '' } }).snippet.title).toBe('IMG_4012');
  expect(buildVideo({ fileName: 'IMG_4012.MOV', privacy: 'private', madeForKids: false, meta: { title: 'x'.repeat(140) } }).snippet.title.length).toBe(100);
});

test('plays a preview only from Google\'s video servers', () => {
  expect(checkStreamUrl('https://rr3---sn-a.googlevideo.com/videoplayback?x=1')).toBeTruthy();
  for (const bad of ['http://rr3.googlevideo.com/x', 'https://googlevideo.com.evil.com/x', 'https://evilgooglevideo.com/x', 'https://a@rr3.googlevideo.com/x', 'https://rr3.googlevideo.com:8443/x', null, '']) expect(checkStreamUrl(bad), String(bad)).toBe(null);
});

test('reads the picture and length of one video, and only of the one asked for', () => {
  const thumb = 'https://photos.fife.usercontent.google.com/pw/abc';
  const item = (k, t = thumb) => [[k, [t, 1, 2], 1, 'c', 2, { 76647426: [19498] }]];
  expect(parseItem(item('AF1QipA'), 'AF1QipA')).toStrictEqual({ thumb, duration: 19498 });
  expect(parseItem(item('AF1QipB'), 'AF1QipA')).toBe(null);
  expect(parseItem(null, 'AF1QipA')).toBe(null);
  expect(parseItem(item('AF1QipA', 'https://evil.example/x'), 'AF1QipA').thumb).toBe(null);
  expect(parseItem([['AF1QipA', [thumb], {}]], 'AF1QipA').duration).toBe(undefined);
});

test('shared-album links come from the album list: /share/<key>?key=<share key>, and none without a share key', () => {
  const AK = 'AbCdEf_0123456789-xyz';
  const { links, next } = parseAlbumLinks([[
    ['AF1QipOwnShared', ['thumb'], 1, 2, 3, 4, [ 'me' ], { 72930366: [null, 'Trip', null, 12, true, AK] }],
    ['AF1QipJoined', ['thumb'], { 72930366: [null, 'Theirs', null, 3, true, AK + 'J'] }],
    ['AF1QipNoKey', ['thumb'], { 72930366: [null, 'No key', null, 3, true, null] }],
    ['AF1QipPrivate', ['thumb'], { 72930366: [null, 'Mine', null, 3, false, AK] }],
    ['AF1QipOdd', ['thumb'], { 72930366: [null, 'Odd', null, 3, true, 'bad key!'] }],
    ['not-a-key', { 72930366: [null, 'x', null, 1, true, AK] }],
  ], 'page2']);
  expect(links.get('AF1QipOwnShared')).toBe(`https://photos.google.com/share/AF1QipOwnShared?key=${AK}`);
  expect(links.get('AF1QipJoined')).toBe(`https://photos.google.com/share/AF1QipJoined?key=${AK}J`);
  expect(links.size, 'no link without a good share key, and none for an album that is not shared').toBe(2);
  expect(next).toBe('page2');
  expect(parseAlbumLinks([[]]).next).toBe(null);
  expect(parseDetails(item({ 19: [['AF1QipA', { 72930366: [null, 'Trip', null, 3, true, null] }], ['AF1QipB', { 72930366: [null, 'Mine', null, 3, false] }]] }), 'AF1QipK').sharedKeys).toStrictEqual(['AF1QipA']);
});
