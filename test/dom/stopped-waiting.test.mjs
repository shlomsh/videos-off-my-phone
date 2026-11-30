// Step 2 after a Stop in an earlier visit, with no Google Photos tab (canvas v53, and the owner's report of 29 Nov:
// "Waiting for Google Photos", never "Comparing"). Put it back in Choose drops the half-sent upload when YouTube
// holds only part of it; then the page waits for Google Photos, first not open, then open and signed out.
import { test, expect, afterAll } from 'vitest';
import { http, HttpResponse } from 'msw';
import { photosTab } from '../support/chrome-page.mjs';
import { page, HALF, UP, BROKE, OTHER, SESSION } from './scenes/stopped.mjs';
import '../../extension/app.js';
import { until } from '../support/until.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const stored = () => page.chrome.storage.local.data;
const tile = (key) => $(`#view li[data-key="${key}"]`).textContent;

test('the half-sent one waits to continue: the heading counts it, and its tile says it carries on', async () => {
  await until(() => page.yt.asked.length && $('[data-f=step-2]'));
  $('[data-f=step-2]').click();
  // YouTube has answered once the copy on the channel waits for Google Photos instead of for YouTube.
  await until(() => $(`#view li[data-key="${UP.key}"]`)?.textContent === 'Waiting');
  expect($('#view h1').textContent).toBe('You stopped. 1 video is waiting.');
  expect(tile(HALF.key)).toBe('Half sentCarries on where it stopped');
  expect($('#view footer').textContent).toBe('The half-sent one carries on where it stopped.Put it back in ChooseContinue with 1');
  expect($('[data-f=step-2]').getAttribute('aria-label')).toBe('Step 2, Move to YouTube, Stopped');
});

test('the ones that stay in Google Photos say why on their tiles', () => {
  expect(tile(BROKE.key)).toBe('Stays in Google PhotosNot fully checked. Also on YouTube.');
  expect(tile(OTHER.key)).toBe('Stays in Google PhotosOn another YouTube channel.');
});

test('the copy on YouTube cannot be compared: its tile says Waiting, and the menu says Google Photos is not open', () => {
  expect(tile(UP.key)).toBe('Waiting');
  expect($('[data-f=gprow]').textContent).toBe('Google Photos: not openOpen Google Photos');
  expect($('#av').getAttribute('aria-label')).toBe('Harbor Lane Home Videos, signed in. Google Photos is not open. Account menu');
});

test('Put it back in Choose: YouTube holds part of it, so the upload is dropped, with a bar and Undo', async () => {
  const asked = [];
  page.server.use(http.put('https://www.googleapis.com/upload/youtube/v3/videos', ({ request }) => {
    asked.push([request.url, request.headers.get('content-range')]);
    return new HttpResponse(null, { status: 308, headers: { range: 'bytes=0-39' } });
  }));
  $('[data-f=putback]').click();
  const undo = await until(() => $('[data-f=undoback]'));
  expect(asked).toEqual([[SESSION, 'bytes */2000000000']]);
  expect([undo.closest('.snack').textContent, $('#live').textContent]).toEqual(['1 put back in Choose.Undo', '1 put back in Choose.']);
  expect([stored()[`upload:${HALF.key}`], stored()[`go:${HALF.key}`]]).toEqual([undefined, undefined]);
});

test('then step 2 waits for Google Photos, and says to open it', () => {
  expect($('#view h1').textContent).toBe('Waiting for Google Photos.');
  expect($('#view .ttl .mute').textContent).toBe('The copies are compared with Google Photos. Open it in Chrome, and keep that tab open.');
});

test('a Google Photos tab that is signed out: step 2 and the menu say to sign in there', async () => {
  page.chrome.tabs.list.push(photosTab({ wiz: null }));
  page.chrome.tabs.onUpdated.fire(7, { status: 'complete' });
  await until(() => $('[data-f=gprow]')?.textContent.startsWith('Google Photos: not signed in'));
  expect($('#view .ttl .mute').textContent).toBe('The copies are compared with Google Photos. Sign in on the Google Photos tab.');
  expect($('[data-f=gprow]').textContent).toBe('Google Photos: not signed inSign in on the Google Photos tab, then try again.Open Google Photos');
  expect($('#av').getAttribute('aria-label')).toBe('Harbor Lane Home Videos, signed in. Google Photos is not signed in. Account menu');
});
