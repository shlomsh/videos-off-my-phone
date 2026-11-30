// Videos sorted in an earlier visit (0.16.0: step 1 sorts, step 2 uploads), and the words the owner approved for
// where they wait: "Approve A and B" (29 Nov 2026) for Move to YouTube, the v51 player, the shared-album tile
// ("Yes, change it"), and the done page for one video. Nothing is uploaded here; one video is deleted at the end.
import { test, expect, afterAll } from 'vitest';
import { page, releaseLibrary, NEW, DEL2 } from './scenes/sorted.mjs';
import '../../extension/app.js';
import { until, openDialog, byText, painted } from '../support/until.mjs';

afterAll(() => page.server.close());
const $ = (s) => document.querySelector(s);
const stored = () => page.chrome.storage.local.data;
const caps = (sel) => [...document.querySelectorAll(`#view ${sel} > li[data-key] .cap`)].map((c) => c.textContent);

test('while the library is still read, Delete and Upload are grey, and the page says why', async () => {
  $('[data-f=step-3]').click();
  await until(() => $('[data-f=bread]'));
  expect($('#view h1').textContent).toBe('Reading your videos…');
  expect([$('[data-f=bread]').textContent, $('[data-f=bread]').disabled]).toEqual(['Delete from Google Photos', true]);
  expect($('#view footer').textContent).toContain('Still reading your videos.');
  $('[data-f=step-2]').click();
  await until(() => $('[data-f=bread2]'));
  expect([$('[data-f=bread2]').textContent, $('[data-f=bread2]').disabled]).toEqual(['Upload 1 to YouTube', true]);
});

test('Choose shows where the sorted ones went, and the header counts what left Google Photos', async () => {
  releaseLibrary();
  $('[data-f=step-1]').click();
  await until(() => document.querySelectorAll('#view ul.grid > li[data-key]').length === 4);
  expect(caps('ul.grid')[0]).toBe('2.74 GB In Move to YouTube');
  expect($('#won').textContent).toBe('1.50 GBout of Google Photos');
  expect($('#won').getAttribute('aria-label')).toBe('1.50 GB out of Google Photos by this app, 1 video. Google Photos empties its trash after 30 days.');
  expect($('[data-f=gprow]').textContent).toBe('Google Photos: open and signed in');
});

test('step 2 holds the one sent to Move to YouTube, ready to move, until the yes there', async () => {
  $('[data-f=step-2]').click();
  await until(() => $('[data-f=moveready]'));
  expect($('#view h1').textContent).toBe('1 video is ready to move.');
  expect(caps('ul.grid')).toEqual(['Ready to move']);
  expect([$('[data-f=putback]').textContent, $('[data-f=moveready]').textContent]).toEqual(['Put it back in Choose', 'Upload 1 to YouTube']);
  expect($('[data-f=step-2]').getAttribute('aria-label')).toBe('Step 2, Move to YouTube, 1 to move');
  expect(Object.keys(stored()).filter((k) => k.startsWith('upload:'))).toEqual([]);
});

test('the player in Choose: Move to YouTube sends it to step 2, and the moment and the note say so', async () => {
  $('[data-f=step-1]').click();
  await until(() => $(`[data-f=watch-${NEW.key}]`));
  $(`[data-f=watch-${NEW.key}]`).click();
  await until(() => $('[data-f=wtick]'));
  expect($('#view h1').textContent).toBe('What should happen to this video?');
  expect([$('[data-f=wbare]').textContent, $('[data-f=wtick]').textContent]).toEqual(['Skip YouTube, send to Delete', 'Move to YouTube']);
  $('[data-f=wtick]').click();
  await painted();
  expect($('.stamp strong').textContent).toBe('Sent to Move to YouTube');
  expect($('#why').textContent).toMatch(/^Sent to Move to YouTube: 1\.31 GB, [^.]+\. It uploads after your yes in step 2\. That was the last one\. Undo$/);
  expect(stored()[`go:${NEW.key}`]).toBeTruthy();
  $('.stamp').click(); // ends the moment: back to the grid, with the bar and its Undo
  await painted();
  expect($('.snack').textContent).toBe('Sent to Move to YouTubeUndo');
  expect(caps('ul.grid')[1]).toBe('1.31 GB In Move to YouTube');
});

test('step 2 with two ready; Put them back in Choose sends both back, with Undo', async () => {
  $('[data-f=step-2]').click();
  await until(() => $('#view h1')?.textContent === '2 videos are ready to move.');
  expect(caps('ul.grid')).toEqual(['Ready to move', 'Ready to move']);
  expect([$('[data-f=putback]').textContent, $('[data-f=moveready]').textContent]).toEqual(['Put them back in Choose', 'Upload 2 to YouTube']);
  expect($('[data-f=step-2]').getAttribute('aria-label')).toBe('Step 2, Move to YouTube, 2 to move');
  $('[data-f=putback]').click();
  const undo = await until(() => $('[data-f=undoback]'));
  expect([undo.closest('.snack').textContent, $('#live').textContent]).toEqual(['2 put back in Choose.Undo', '2 put back in Choose.']);
  expect(Object.keys(stored()).filter((k) => k.startsWith('go:'))).toEqual([]);
});

test('step 3 names the shared album under the tile of the video in it', async () => {
  $('[data-f=step-3]').click();
  await until(() => $('#view ul[data-key=dgrid]')?.textContent.includes('Family'));
  expect(caps('ul[data-key=dgrid]')).toEqual([
    '900 MBNo copy, your choiceIn the shared album “Family”. Deleting this video takes it out of the album for everyone.',
    '600 MBNo copy, your choice',
  ]);
});

test('the step 3 player for one with no copy: Move to YouTube first sends it to step 2, and says so', async () => {
  $(`[data-f=watch-${DEL2.key}]`).click();
  await until(() => $('[data-f=wtick]'));
  expect($('#view h1').textContent).toBe('Delete it, or move it to YouTube first?');
  expect($('#view .ttl .mute').textContent).toMatch(/^600 MB, .+\. It has no YouTube copy\.$/);
  expect($('#why').textContent).toBe('It has no YouTube copy. Deleting asks you first.');
  expect([$('[data-f=wbare]').textContent, $('[data-f=wtick]').textContent]).toEqual(['Delete from Google Photos', 'Move to YouTube first']);
  $('[data-f=wtick]').click();
  await until(() => $('#view h1')?.textContent === '1 video is ready to delete.');
  expect($('#live').textContent).toBe('It is in step 2 now, ready to move.');
  expect([stored()[`mark:${DEL2.key}`], !!stored()[`go:${DEL2.key}`]]).toEqual([undefined, true]);
});

test('its yes question names the shared album, and the yes deletes it', async () => {
  $('#view ul[data-key=dgrid] input[type=checkbox]').click();
  await painted();
  $('[data-f=send]').click();
  const d = await openDialog();
  expect(d.querySelector('h2').textContent).toBe('Delete it from Google Photos?');
  expect(d.textContent).toContain('It is in the shared album “Family”, so deleting it also takes it out of that album for everyone in it.');
  byText(d, 'Delete from Google Photos').click();
  await until(() => $('#view h1')?.textContent === 'It is in the Google Photos trash.');
  expect(page.site.trashCalls).toEqual(['contentAF1QipDel3xxxxxxxxxx']);
});

test('the done page speaks of one video, and the counter adds it', () => {
  expect($('#view .ttl > .mute').textContent).toBe('IMG_0203.MOV, 900 MB.');
  expect($('#ph3h').textContent).toBe('Now remove it from your iPhone');
  expect([$('.fdlg strong').textContent, $('.fdlg .fsub').textContent]).toEqual(['Allow “Google Photos” to delete this video?', 'It will be in Recently Deleted for 30 days.']);
  expect($('.ph3n').textContent).toBe('Your iPhone keeps it in Recently Deleted for 30 days. The space comes back after that.');
  expect($('.gain strong').textContent).toBe('+900 MB · 2.40 GB out of Google Photos so far');
  expect($('#won').getAttribute('aria-label')).toBe('2.40 GB out of Google Photos by this app, 2 videos. Google Photos empties its trash after 30 days.');
});
