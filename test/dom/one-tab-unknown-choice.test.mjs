// Scene w3 (release manager, 30 Nov 2026): one Google Photos tab, his own and signed in, and a Delete choice saved for
// a video this library does not have (Google Photos returns no data for it). That choice is forgotten, as before
// the two-tab guard of build016b; the choices for videos it has stay.
import { test, expect, afterAll } from 'vitest';
import { page } from './scenes/tab-unknown-choice.mjs';
import '../../extension/app.js';
import { until } from '../support/until.mjs';
import { N1, S1, M1, X1 } from '../support/two-tabs.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const keys = (p) => Object.keys(page.chrome.storage.local.data).filter((k) => k.startsWith(p)).sort();

test('w3: the choice for a video Google Photos does not have is forgotten; the others stay', async () => {
  expect(keys('mark:')).toEqual([`mark:${N1}`, `mark:${S1}`, `mark:${X1}`]);
  await until(() => $('[data-f=step-3]'));
  $('[data-f=step-3]').click();
  await until(() => !keys('mark:').includes(`mark:${X1}`));
  await until(() => $('#view h1')?.textContent === '2 videos are ready to delete.');
  expect(keys('mark:')).toEqual([`mark:${N1}`, `mark:${S1}`]);
  expect(keys('go:')).toEqual([`go:${M1}`]);
});
