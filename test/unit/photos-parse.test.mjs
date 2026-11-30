// How lib/photos.js reads Google Photos' answers: the library list, sizes and quality, a video's albums, and the
// search for videos still in the library. Anything in an unknown shape stops the app; it is never guessed at.
import { test, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { parseLibraryPage, parseBulkInfo, parseDetails, findInLibrary, listVideos } from '../../extension/lib/photos.js';
import { StopError } from '../../extension/lib/transfer.js';
import { installPageChrome, photosTab } from '../support/chrome-page.mjs';
import { photosSite, videosOf, cid } from '../support/photos-site.mjs';

const server = setupServer();
beforeAll(() => { server.listen({ onUnhandledRequest: 'error' }); });
afterEach(() => { server.resetHandlers(); });
afterAll(() => { server.close(); });

const A = 'AF1QipAAAA1';
const CID = 'ContentIdContentIdContent01';
const VIDEO = 76647426;
const ALBUM = 72930366;

// ---- the library list: only your own, finished videos

/** One library item as Google Photos lists it; `o` replaces fields by index. */
const item = (key, o = {}) => Object.assign([key, ['https://photos.fife.usercontent.google.com/x'], 5, CID, 0, 5, 0, [[1]], null, null, null, null, null, { [VIDEO]: [1234] }], o);

const listed = (contentId, duration = 1234) => [{ key: A, timestamp: 5, duration, thumb: 'https://photos.fife.usercontent.google.com/x', contentId }];
for (const [what, it, videos] of [
  ['your own finished video is listed', item(A), listed(CID)],
  ['a video of no length is listed', item(A, { 13: { [VIDEO]: [0] } }), listed(CID, 0)],
  ['a video with an odd content id is listed without it', item(A, { 3: 'short' }), listed(null)],
  ['a photo is left out', item(A, { 13: {} }), []],
  ['a video shared with you is left out', item(A, { 7: [[27]] }), []],
  ['a video shared with you, among other flags, is left out', item(A, { 7: [[1], [3, 27]] }), []],
  ['a video with no flags is left out', item(A, { 7: null }), []],
  ['a video still uploading from the phone is left out', item(A, { 12: [20] }), []],
  ['an item whose key is not a Google Photos key is left out', item('XYZ123'), []],
]) {
  test(`in the library list, ${what}`, () => {
    expect(parseLibraryPage([[it], null]).videos).toStrictEqual(videos);
  });
}

test('a library page counts every item it read, and gives the oldest date and the next page', () => {
  const page = parseLibraryPage([[item(A, { 2: 900 }), item('AF1QipB', { 13: {} }), item('AF1QipC', { 2: 700 })], 'next']);
  expect([page.scanned, page.oldest, page.next]).toStrictEqual([3, 700, 'next']);
});

test('the last library page has no next page', () => {
  expect(parseLibraryPage([[item(A)], '']).next).toBe(null);
});

for (const bad of [null, { error: 1 }, [null], ['x'], [{}]]) {
  test(`the library list stops when its format changes: ${JSON.stringify(bad)}`, () => {
    expect(() => parseLibraryPage(bad)).toThrow(StopError);
  });
}

// ---- sizes and quality, for the keys asked for only

/** One row of the bulk answer: name, size, and the quality field last (or `q` given as the whole last field). */
const bulkRow = (key, q) => { const d = []; d[3] = `${key}.MOV`; d[9] = 7; d.push(q); return [key, d]; };
for (const [what, last, info] of [
  ['held in Original quality', [1, 7, 2], { fileName: `${A}.MOV`, size: 7, original: true }],
  ['held in Storage saver', [1, 7, 1], { fileName: `${A}.MOV`, size: 7, original: false }],
  ['with no quality said', [2], { fileName: `${A}.MOV`, size: 7, original: undefined }],
  ['with no quality field', 'x', { fileName: `${A}.MOV`, size: 7, original: undefined }],
]) {
  test(`a video ${what} reads as ${JSON.stringify(info.original)}`, () => {
    expect(parseBulkInfo([[null, [bulkRow(A, last)]]], [A]).get(A)).toStrictEqual(info);
  });
}

test('sizes and quality of keys not asked for are left out', () => {
  const m = parseBulkInfo([[null, [bulkRow(A, [1, 7, 2]), bulkRow('AF1QipZ', [1, 7, 2]), ['AF1QipB', null]]]], [A, 'AF1QipB']);
  expect([...m.keys()]).toStrictEqual([A]);
});

for (const bad of [null, [], [[null]], [[null, 'rows']]]) {
  test(`sizes and quality stop when the format changes: ${JSON.stringify(bad)}`, () => {
    expect(() => parseBulkInfo(bad, [A])).toThrow(StopError);
  });
}

// Google Photos answers with the space and quality fields only when they are asked for at 24 and 35 (checked on a
// real account: with the last [] at 34, quality is missing). This answer does the same.
test('listing asks Google Photos for the size and quality where it answers them', async () => {
  const site = photosSite(videosOf([{ key: A, name: 'a.MOV', size: 300 }]));
  server.use(http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', async ({ request }) => {
    if (new URL(request.url).searchParams.get('rpcids') !== 'EWgK9e') return undefined;
    const [[[keys], [fields]]] = JSON.parse(JSON.parse(new URLSearchParams(await request.text()).get('f.req'))[0][0][1]);
    const rows = keys.map(([k]) => { const d = []; d[3] = 'a.MOV'; if (Array.isArray(fields[24])) d[9] = 300; if (Array.isArray(fields[35])) d.push([1, 300, 2]); return [k, d]; });
    const env = JSON.stringify([['wrb.fr', 'EWgK9e', JSON.stringify([[null, rows]]), null, null, null, 'generic']]);
    return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`, { headers: { 'content-type': 'application/json; charset=utf-8' } });
  }), ...site.handlers);
  const tab = photosTab();
  installPageChrome({ tabs: [tab] });
  const { value } = await listVideos(tab.id).next();
  expect(value.videos.map((v) => [v.key, v.size, v.original, v.contentId])).toStrictEqual([[A, 300, true, cid(A)]]);
});

// ---- a video's albums: unreadable is never "not shared"

/** Google Photos' details of A, in the albums `albums` ([key, meta]). */
const details = (albums) => { const d = []; d[0] = A; d[2] = 'a.MOV'; d[5] = 1; d[11] = CID; d[19] = albums; d[30] = [1, 1, 2]; return [d]; };
const album = (key, title, shared) => [key, { [ALBUM]: [null, title, null, 1, shared] }];

test('the shared albums of a video are named, with their keys; the others are not', () => {
  const d = parseDetails(details([album('AF1QipAlb1', 'Trip', true), album('AF1QipAlb2', 'Mine', false)]), A);
  expect([d.sharedAlbums, d.sharedKeys, d.albums.map((x) => x.title)]).toStrictEqual([['Trip'], ['AF1QipAlb1'], ['Trip', 'Mine']]);
});

test('a video in no album has no shared albums', () => {
  expect(parseDetails(details(undefined), A).sharedAlbums).toStrictEqual([]);
});

for (const [what, albums] of [
  ['an album with no details', [['AF1QipAlb1', {}]]],
  ['an album with an odd key', [album('nope', 'Trip', true)]],
  ['an album that is not a list', ['AF1QipAlb1']],
]) {
  test(`an unreadable album list stops rather than counting as unshared: ${what}`, () => {
    expect(() => parseDetails(details(albums), A)).toThrow(StopError);
  });
}

for (const [given, contentId] of [[CID, CID], ['short', null], [null, null], [12345678901234567890, null]]) {
  test(`a content id given as ${JSON.stringify(given)} reads as ${JSON.stringify(contentId)}`, () => {
    const d = details([]); d[0][11] = given;
    expect(parseDetails(d, A).contentId).toBe(contentId);
  });
}

// ---- which of the wanted videos are still in the library

const DAY = 86_400_000;
/** Four library pages, newest first: a (day 100), b (day 90), c (day 10), d (day 1). `read` counts the pages read. */
const library = (read) => (async function* () {
  for (const [key, oldest] of [['a', 100 * DAY], ['b', 90 * DAY], ['c', 10 * DAY], ['d', 1 * DAY]]) { read.push(key); yield { videos: [{ key }], scanned: 1, oldest }; }
}());

for (const [what, wanted, found, pages] of [
  ['one on the first page', [{ key: 'a', timestamp: 100 * DAY }], ['a'], ['a']],
  ['one on the first page and one on the third', [{ key: 'a', timestamp: 100 * DAY }, { key: 'c', timestamp: 12 * DAY }], ['a', 'c'], ['a', 'b', 'c']],
  ['one gone (in the trash): read until well past its day', [{ key: 'zz', timestamp: 95 * DAY }], [], ['a', 'b']],
  ['one gone, three days before a page: read one page more', [{ key: 'zz', timestamp: 93 * DAY }], [], ['a', 'b', 'c']],
  ['one gone whose day is not known: read everything', [{ key: 'zz' }], [], ['a', 'b', 'c', 'd']],
  ['nothing', [], [], []],
]) {
  test(`looking in the library for ${what}`, async () => {
    const read = [];
    expect([[...await findInLibrary(1, wanted, null, library(read))], read]).toStrictEqual([found, pages]);
  });
}
