// Step 1 to step 3 with videos that have no YouTube copy (0.16.0, option A of 29 Nov): the grid sorts, ticks go to
// Delete with no copy, "Tick all N" ticks every page, and one yes deletes every ticked one after listing each.
import { test, expect, afterAll } from 'vitest';
import { page } from './scenes/eight.mjs';
import '../../extension/app.js';
import { until, openDialog, gone, byText, painted } from '../support/until.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const sizesShown = () => [...document.querySelectorAll('#view ul.grid > li[data-key] .cap b')].map((b) => b.textContent);

test('step 1 lists every video of the library, largest first, and Newest first sorts by the day taken', async () => {
  await until(() => $('#view h1')?.textContent === 'Which videos should leave?' && document.querySelectorAll('#view ul.grid input[type=checkbox]').length === 8);
  expect(sizesShown()).toEqual(['3.40 GB', '2.10 GB', '1.50 GB', '1.20 GB', '900 MB', '700 MB', '600 MB', '500 MB']);
  expect($('[role=radiogroup][aria-label=Show]').textContent).toBe('Largest firstNewest first');
  $('input[name=sort][value=new]').click();
  await painted();
  expect(sizesShown()).toEqual(['1.20 GB', '900 MB', '3.40 GB', '600 MB', '2.10 GB', '700 MB', '1.50 GB', '500 MB']);
  $('input[name=sort][value=big]').click();
  await painted();
  expect(sizesShown()[0]).toBe('3.40 GB');
});

test('Tick all on this page, then Send to Delete with no copy: a bar with Undo and Proceed with Delete, nothing deleted', async () => {
  byText(document, 'Tick all on this page').click();
  await painted();
  expect([...document.querySelectorAll('#view ul.grid input[type=checkbox]')].every((b) => b.checked)).toBe(true);
  const send = $('[data-f=senddel]');
  expect(send.textContent).toBe('Send 8 to Delete, no copy');
  send.click();
  const bar = await until(() => $('.snack [data-f=godelete]')?.closest('.snack'));
  expect(bar.textContent).toBe('8 sent to Delete with no YouTube copy, 10.90 GB. Nothing is deleted yet.UndoProceed with Delete');
  expect(page.site.trashCalls).toEqual([]);
  expect(Object.keys(page.chrome.storage.local.data).filter((k) => k.startsWith('mark:')).length).toBe(8);
});

test('step 3 shows 6 a page; Tick all 8 ticks every page, and the footer says so', async () => {
  $('[data-f=godelete]').click();
  await until(() => $('#view h1')?.textContent === '8 videos are ready to delete.' && document.querySelectorAll('#view ul[data-key=dgrid] > li').length === 6);
  expect($('[data-f=count3]').textContent).toBe('0 of 8 ticked.');
  expect($('[data-f=send]').disabled).toBe(true);
  const all = $('[data-f=deltickall]');
  expect(all.textContent).toBe('Tick all 8');
  all.click();
  await painted();
  expect($('[data-f=count3]').textContent).toBe('8 of 8 ticked:8 with no copyUndo');
  expect($('[data-f=deltickall]').textContent).toBe('Untick all');
  expect($('[data-f=send]').textContent).toBe('Delete 8 from Google Photos, 10.90 GB');
  $('[data-f=dnext]').click();
  await painted();
  expect([...document.querySelectorAll('#view ul[data-key=dgrid] input[type=checkbox]')].map((b) => b.checked)).toEqual([true, true]);
});

test('the question lists all 8, on both pages; Cancel deletes nothing and keeps the ticks', async () => {
  $('[data-f=send]').click();
  const d = await openDialog();
  expect(d.querySelector('h2').textContent).toBe('Delete these 8 from Google Photos?');
  const rows = [...d.querySelectorAll('ul.many3 > li')];
  expect(rows.map((li) => li.title)).toEqual(['IMG_0003.MOV', 'IMG_0005.MOV', 'IMG_0007.MOV', 'IMG_0001.MOV', 'IMG_0002.MOV', 'IMG_0006.MOV', 'IMG_0004.MOV', 'IMG_0008.MOV']);
  expect(rows.every((li) => li.textContent.includes('No copy, your choice'))).toBe(true);
  expect(document.activeElement).toBe(byText(d, 'Cancel'));
  byText(d, 'Cancel').click();
  await gone(d);
  expect(page.site.trashCalls).toEqual([]);
  expect($('[data-f=count3]').textContent).toBe('8 of 8 ticked:8 with no copyUndo');
});

test('one yes deletes all 8, one by one, each read back from the trash', async () => {
  $('[data-f=send]').click();
  const d = await openDialog();
  byText(d, 'Delete 8 from Google Photos').click();
  await until(() => page.site.trashed.size === 8 && !document.querySelector('[data-f=stopmany]') && $('#view h1'));
  expect(page.site.trashCalls.length).toBe(8);
  expect(page.site.calls.filter((c) => c === 'XwAOJf').length).toBe(8);
  const notes = Object.entries(page.chrome.storage.local.data).filter(([k]) => k.startsWith('trash:'));
  expect(notes.map(([, e]) => e.state)).toEqual(Array(8).fill('trashed'));
});
