// Scene w1 (release manager, 30 Nov 2026): a signed-out Google Photos tab was opened first, his own signed-in one
// second, and the app was opened with no ?tab=. The library is read through his tab; his choices stay as they were.
import { test, expect, afterAll } from 'vitest';
import { page } from './scenes/tabs-signed-out.mjs';
import '../../extension/app.js';
import { until } from '../support/until.mjs';
import { U1, N1, S1, M1 } from '../support/two-tabs.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const keys = (p) => Object.keys(page.chrome.storage.local.data).filter((k) => k.startsWith(p)).sort();

test('w1: the library is read through the signed-in tab, and Choose lists the unsorted video', async () => {
  await until(() => $('#view h1')?.textContent === 'Which videos should leave?' && $(`#view ul.grid > li[data-key=${U1}]`));
  expect(page.site.calls).toContain('lcxiM');
  const tiles = [...document.querySelectorAll('#view ul.grid > li[data-key]')];
  expect(tiles.filter((li) => !li.querySelector('.away')).map((li) => li.dataset.key), 'to choose').toEqual([U1]);
  expect(tiles.filter((li) => li.querySelector('.away')).map((li) => li.dataset.key).sort(), 'already chosen').toEqual([M1, N1, S1]);
});

test('w1: the choices stay as stored, and step 3 has both Delete choices', async () => {
  expect(keys('mark:')).toEqual([`mark:${N1}`, `mark:${S1}`]);
  expect(keys('go:')).toEqual([`go:${M1}`]);
  $('[data-f=step-3]').click();
  await until(() => $('#view h1')?.textContent === '2 videos are ready to delete.');
  expect(keys('mark:')).toEqual([`mark:${N1}`, `mark:${S1}`]);
  expect(keys('go:')).toEqual([`go:${M1}`]);
});
