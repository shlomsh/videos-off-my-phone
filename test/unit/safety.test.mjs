// What the app must never do or say, whatever else changes (brought back for 0.16.0 from the old batch test).
// 1. The album list is read only one way: Z5xsfc, read-only, with these exact arguments, page by page, at most 10
//    pages (v60, owner: "Album name"). Run through the real lib/photos.js in a Google Photos tab, answered by MSW.
// 2. The shipped files hold no call that changes an album, the locked folder or deletes, and no banned words.
//    Here the source is read, because the point is that such a call or phrase is nowhere at all.
import { test, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { installPageChrome, photosTab } from '../support/chrome-page.mjs';
import { getAlbumLinks } from '../../extension/lib/photos.js';

const ALBUM = 72930366;
const album = (key, shared, share) => [key, null, { [ALBUM]: [null, `Album ${key}`, null, 3, shared, share] }];
// What Google Photos answers for each page token: [albums, next token].
let pages = {};
const asked = [];
const server = setupServer(http.post('https://photos.google.com/_/PhotosUi/data/batchexecute', async ({ request }) => {
  const id = new URL(request.url).searchParams.get('rpcids');
  const arg = JSON.parse(JSON.parse(new URLSearchParams(await request.text()).get('f.req'))[0][0][1]);
  asked.push([id, arg]);
  const env = JSON.stringify([['wrb.fr', id, JSON.stringify(pages[arg[0] ?? 'first']), null, null, null, 'generic']]);
  return new HttpResponse(`)]}'\n\n${env.length}\n${env}\n`);
}));
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
const tab = photosTab();
installPageChrome({ tabs: [tab] });
const ARGS = (next) => [next, null, null, null, 1, null, null, 100, [2], 5];

test('the album list is read with Z5xsfc and its exact arguments, page by page, and only shared albums with a share key get a link', async () => {
  asked.length = 0;
  pages = {
    first: [[album('AF1QipAlbumOne1', true, 'ShareKeyOne123'), album('AF1QipAlbumMine', false, 'ShareKeyMine12')], 'tokenTwo'],
    tokenTwo: [[album('AF1QipAlbumTwo2', true, 'ShareKeyTwo456'), album('AF1QipAlbumNoKey', true, null)], null],
  };
  const links = await getAlbumLinks(tab.id);
  expect(asked).toStrictEqual([['Z5xsfc', ARGS(null)], ['Z5xsfc', ARGS('tokenTwo')]]);
  expect([...links]).toStrictEqual([
    ['AF1QipAlbumOne1', 'https://photos.google.com/share/AF1QipAlbumOne1?key=ShareKeyOne123'],
    ['AF1QipAlbumTwo2', 'https://photos.google.com/share/AF1QipAlbumTwo2?key=ShareKeyTwo456'],
  ]);
});

test('a list that never ends is read 10 pages at most', async () => {
  asked.length = 0;
  pages = new Proxy({}, { get: (_, t) => [[], String(t === 'first' ? 1 : Number(t) + 1)] });
  await getAlbumLinks(tab.id);
  expect(asked.map(([, a]) => a[0])).toStrictEqual([null, '1', '2', '3', '4', '5', '6', '7', '8', '9']);
});

const shipped = (ext) => ['', 'lib/', 'ui/'].flatMap((d) => {
  const dir = new URL(`../../extension/${d}`, import.meta.url);
  return fs.readdirSync(dir).filter((f) => ext.test(f)).map((f) => fs.readFileSync(new URL(f, dir), 'utf8'));
}).join('\n');
const code = shipped(/\.js$/);

for (const [what, banned] of [
  ['removing from an album, the locked folder, or an HTTP DELETE', /ycV3Nd|StLnCe|LjmOue|method: 'DELETE'/],
  ['making, filling or reading what is in an album, or the albums of earlier versions', /OXvT9d|E1Cajb|snAcKc|createAlbum|addToAlbum|albumItems|listAlbums|albumKey/i],
]) {
  test(`no code for ${what}`, () => {
    expect(code.match(banned)?.[0] ?? null).toBeNull();
  });
}

test('one place reads the album list, and one place moves to the trash', () => {
  expect(code.match(/Z5xsfc/g)).toHaveLength(1);
  expect(code.match(/XwAOJf/g)).toHaveLength(1);
});

test('the banned words are in no shipped file ("Safe to delete", "Delete without a copy")', () => {
  expect(shipped(/\.(js|html|css|json)$/).match(/Safe to delete|Delete without a copy/i)?.[0] ?? null).toBeNull();
});
