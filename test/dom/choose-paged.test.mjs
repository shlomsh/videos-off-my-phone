// Choose on a library of several pages, with addresses that expired (risk (e) of 0.16.0): the library is read as far
// as the grid needs and then on from where it stopped, to the last page; a picture that does not come is read once
// more from a new address, and so is a preview that does not play.
import { test, expect, afterAll } from 'vitest';
import { page, VIDEOS } from './scenes/paged.mjs';
import '../../extension/app.js';
import { until } from '../support/until.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const tiles = () => [...document.querySelectorAll('#view ul.grid > li[data-key]')].map((li) => li.dataset.key);
const pictured = () => [...document.querySelectorAll('#view ul.grid > li[data-key] img')].filter((i) => i.src.startsWith('data:image/png;base64,')).length;
const keys = (from, to) => VIDEOS.slice(from, to).map((v) => v.key);

test('Choose reads the library only as far as its first page needs: two pages of it', async () => {
  await until(() => tiles().length === 12 && $('#view h1')?.textContent === 'Which videos should leave?');
  expect(tiles()).toEqual(keys(0, 12));
  expect(page.tokens).toEqual([null, 'p2']);
});

test('a picture whose address expired is read again from a new address, and shown', async () => {
  await until(() => pictured() === 12);
  expect(page.site.calls.filter((id) => id === 'VrseUb'), 'one new address, for that one').toHaveLength(1);
});

test('the next page shows what was read; Read more videos reads on from where it stopped, to the last page', async () => {
  expect($('[data-f=next]').getAttribute('aria-label')).toBe('Next page');
  $('[data-f=next]').click();
  await until(() => tiles()[0] === VIDEOS[12].key);
  expect(tiles()).toEqual(keys(12, 20));
  expect(page.tokens).toEqual([null, 'p2']);
  expect($('[data-f=next]').getAttribute('aria-label')).toBe('Read more videos');
  $('[data-f=next]').click();
  await until(() => tiles()[0] === VIDEOS[24].key);
  expect(tiles()).toEqual(keys(24, 30));
  expect(page.tokens).toEqual([null, 'p2', 'p3']);
});

test('a preview whose play address expired asks once for a new address, and plays from it', async () => {
  $('[data-f=watch-AF1QipP27]').click();
  const video = await until(() => document.querySelector('.clip video'));
  expect(video.src).toBe('https://rr1---sn-x.googlevideo.com/videoplayback?id=AF1QipP27&itag=m22');
  expect(page.played.filter((p) => p.includes('P27'))).toEqual(['stale-AF1QipP27=m22', 'stale-AF1QipP27=m18', 'AF1QipP27=m22']);
  expect(document.querySelector('#view').textContent).not.toContain('Google Photos has no preview of this one.');
});
