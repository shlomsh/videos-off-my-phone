// Step 3 with videos on YouTube: each copy is read from YouTube again just before the question (0.16.0's v1 safety
// scene). When YouTube does not answer, or its copy differs, no question opens and nothing goes to the trash.
import { test, expect, afterAll } from 'vitest';
import { page, MOVED } from './scenes/moved.mjs';
import '../../extension/app.js';
import { until, openDialog, gone, byText, painted } from '../support/until.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const tiles = () => [...document.querySelectorAll('#view ul[data-key=dgrid] > li')];
const tickAll = async () => { $('[data-f=deltickall]').click(); await painted(); };
const notice = () => until(() => $('#view h1')?.textContent === 'Nothing was deleted.' && $('#view'));

test('both moved videos wait in step 3, each marked On YouTube', async () => {
  await until(() => page.yt.asked.length && $('[data-f=step-3]'));
  $('[data-f=step-3]').click();
  await until(() => tiles().length === 2);
  expect($('#view h1').textContent).toBe('2 videos are ready to delete.');
  expect(tiles().map((li) => li.querySelector('.cap').textContent)).toEqual(['2.74 GBOn YouTube', '1.31 GBOn YouTube']);
  expect($('[data-f=count3]').textContent).toBe('0 of 2 ticked.');
});

test('YouTube is asked again before the question, which lists both as on YouTube', async () => {
  await tickAll();
  const before = page.yt.asked.length;
  $('[data-f=send]').click();
  const d = await openDialog();
  expect(page.yt.asked.slice(before).flat().sort()).toEqual(['ytMov1', 'ytMov2']);
  expect(d.querySelector('h2').textContent).toBe('Delete these 2 from Google Photos?');
  expect([...d.querySelectorAll('ul.many3 > li')].map((li) => [li.title, li.querySelector('.l1').textContent])).toEqual([
    ['IMG_0101.MOV', '2.74 GBOn YouTube'], ['IMG_0102.MOV', '1.31 GBOn YouTube']]);
  byText(d, 'Cancel').click();
  await gone(d);
  expect(page.site.trashCalls).toEqual([]);
});

test('YouTube does not answer: no question, nothing deleted, and the reason is shown', async () => {
  page.yt.answering(false);
  $('[data-f=send]').click();
  const view = await notice();
  expect(view.textContent).toContain('YouTube did not answer, so the copy could not be checked.');
  expect(document.querySelector('dialog[open]')).toBe(null);
  expect(page.site.trashCalls).toEqual([]);
  expect(page.site.trashed.size).toBe(0);
});

test('YouTube has a different size for one: no question, nothing deleted, and that one leaves Delete for a look', async () => {
  page.yt.answering(true);
  page.yt.videos.set('ytMov2', { size: MOVED[1].size - 1 });
  $('[data-f=backlist]').click();
  await until(() => tiles().length === 2);
  expect($('[data-f=count3]').textContent).toBe('1 of 2 ticked:1 on YouTube'); // the one the stopped check was at is unticked
  await tickAll();
  $('[data-f=send]').click();
  const view = await notice();
  expect(view.textContent).toContain('IMG_0102.MOV: YouTube has not confirmed the full size.');
  expect(document.querySelector('dialog[open]')).toBe(null);
  expect(page.site.trashCalls).toEqual([]);
  $('[data-f=backlist]').click();
  await until(() => tiles().length === 1);
  expect($('#view h1').textContent).toBe('1 video is ready to delete.');
  expect($('[data-f=step-2]').getAttribute('aria-label')).toBe('Step 2, Move to YouTube, 1 needs you');
});

test('the one whose copy was confirmed again is deleted after its own question, and remembered as deleted', async () => {
  expect($('[data-f=count3]').textContent).toBe('1 of 1 ticked:1 on YouTube');
  $('[data-f=send]').click();
  const d = await openDialog();
  expect(d.querySelector('h2').textContent).toBe('Delete it from Google Photos?');
  expect(d.querySelector('strong').textContent).toBe('IMG_0101.MOV');
  expect(d.textContent).toContain('On YouTube, Private. Checked just now.');
  expect(d.textContent).toContain('The YouTube copy stays.');
  byText(d, 'Delete from Google Photos').click();
  await until(() => page.site.trashed.size === 1 && !$('[data-f=stopmany]') && $('#view h1')?.textContent !== '1 video is ready to delete.');
  expect(page.site.trashCalls).toEqual(['contentAF1QipMov1xxxxxxxxxx']);
  expect(typeof page.chrome.storage.local.data['upload:AF1QipMov1'].deletedAt).toBe('string');
  expect(page.chrome.storage.local.data['upload:AF1QipMov2'].deletedAt).toBe(undefined);
});
