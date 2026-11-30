// Scene w4 (release manager, 30 Nov 2026): the app was opened from his own Google Photos tab (?tab=), which is signed
// out, while a tab of another account (/u/1/, signed in, an empty library) was opened earlier. His choices should be
// kept: the other account does not have them, and that is no reason to forget them. On build016c they are erased.
import { test, expect, afterAll } from 'vitest';
import { page } from './scenes/tabs-own-signed-out.mjs';
import '../../extension/app.js';
import { until, painted } from '../support/until.mjs';
import { N1, S1, M1 } from '../support/two-tabs.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const keys = (p) => Object.keys(page.chrome.storage.local.data).filter((k) => k.startsWith(p)).sort();

// Known gap, the owner's decision (30 Nov 2026): "Yes, fix in 0.16.1". test.fails turns red the day it passes, so
// this mark is taken out then.
test.fails('w4: after every read settles and step 3 opens, his choices are all still there (0.16.1: a signed-out own tab plus a signed-in other account still erases choices; the fix is to recognise his account)', async () => {
  expect(location.search).toBe('?tab=7');
  await until(() => $('#view h1')?.textContent && $('[data-f=step-3]') && !$('#view .loading, #view [aria-busy=true]'));
  $('[data-f=step-3]').click();
  await until(() => /ready to delete|Nothing|Reading/.test($('#view h1')?.textContent ?? ''));
  await painted();
  expect.soft(keys('mark:'), 'Delete choices').toEqual([`mark:${N1}`, `mark:${S1}`]);
  expect.soft(keys('go:'), 'Move to YouTube choices').toEqual([`go:${M1}`]);
});
