import { test, expect } from 'vitest';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import { copiesStay, onlyCopies, PLAYER, READING, phoneWords, doneWords, initial, START, PHOTOS_WAIT, PHOTOS_ROW } from '../../extension/ui/text.js';

test('the delete question speaks of YouTube copies by the real count', () => {
  expect(copiesStay(1, 1)).toBe('The YouTube copy stays. ');
  expect(copiesStay(2, 2)).toBe('The YouTube copies stay. ');
  expect(copiesStay(6, 6)).toBe('The YouTube copies stay. ');
  expect(copiesStay(1, 2)).toBe('1 has a YouTube copy, which stays. ');
  expect(copiesStay(1, 6)).toBe('1 has a YouTube copy, which stays. ');
  expect(copiesStay(2, 3)).toBe('2 have YouTube copies, which stay. ');
  expect(copiesStay(5, 6)).toBe('5 have YouTube copies, which stay. ');
  // None has a copy: the sentence is left out.
  expect(copiesStay(0, 1)).toBe('');
  expect(copiesStay(0, 4)).toBe('');
});

test('the done page says it or them by the count, also in the iPhone picture', () => {
  expect(phoneWords(1)).toStrictEqual({
    it: 'it', ask: 'Allow “Google Photos” to delete this video?', sub: 'It will be in Recently Deleted for 30 days.', head: 'Now remove it from your iPhone',
  });
  expect(phoneWords(2)).toStrictEqual({
    it: 'them', ask: 'Allow “Google Photos” to delete 2 videos?', sub: 'They will be in Recently Deleted for 30 days.', head: 'Now remove them from your iPhone',
  });
  expect(phoneWords(6).ask).toBe('Allow “Google Photos” to delete 6 videos?');
});

test('the phone picture shows the channel letter, or nothing when it is not known', () => {
  expect(initial('Harbor Lane Home Videos')).toBe('H');
  expect(initial('maple street')).toBe('M');
  expect(initial('  ölund')).toBe('Ö');
  expect(initial('😀 fun')).toBe('😀');
  expect(initial('')).toBe('');
  expect(initial(undefined)).toBe('');
  expect(initial(null)).toBe('');
});

test('the delete question says which have no YouTube copy, so their only copy goes (v51)', () => {
  expect(onlyCopies(1)).toBe('1 has no YouTube copy, so this is its only copy. ');
  expect(onlyCopies(2)).toBe('2 have no YouTube copy, so these are their only copies. ');
  expect(onlyCopies(6)).toBe('6 have no YouTube copy, so these are their only copies. ');
  expect(onlyCopies(0)).toBe('');
  expect(!/anywhere else/.test(onlyCopies(1) + onlyCopies(3))).toBeTruthy();
});

test('the step 3 player and the grey button while reading use the v51 words', () => {
  expect(PLAYER.del).toStrictEqual({
    title: 'Delete it, or move it to YouTube first?', bare: 'Delete from Google Photos', copy: 'Move to YouTube first',
    facts: 'It has no YouTube copy.', note: 'It has no YouTube copy. Deleting asks you first.',
  });
  expect(PLAYER.choose).toStrictEqual({ title: 'What should happen to this video?', bare: 'Skip YouTube, send to Delete', copy: 'Move to YouTube' });
  expect(READING).toStrictEqual({ button: 'Delete from Google Photos', why: 'Still reading your videos.' });
  expect(READING.button).not.toBe('Delete'); // never a bare "Delete"
});

test('the done page follows one count, the videos deleted in this visit, also after two single deletes (v52)', () => {
  const one = doneWords([{ fileName: 'IMG_4101.MOV', size: 2_000_000_000 }]);
  expect(one.title).toBe('It is in the Google Photos trash.');
  expect(one.facts).toBe('IMG_4101.MOV, 2.00 GB.');
  expect(one.sub).toBe('It will be in Recently Deleted for 30 days.');
  expect(one.head).toBe('Now remove it from your iPhone');
  expect(one.it).toBe('it');
  expect(one.ask).toBe('Allow “Google Photos” to delete this video?');
  // 1 then 1: two single deletes in one visit read as 2, the heading included.
  const two = doneWords([{ fileName: 'IMG_4101.MOV', size: 2_000_000_000 }, { fileName: 'IMG_4102.MOV', size: 750_000_000 }]);
  expect(two.title).toBe('2 are in the Google Photos trash.');
  expect(two.facts).toBe('2 videos, 2.75 GB.');
  expect(two.sub).toBe('They will be in Recently Deleted for 30 days.');
  expect(two.head).toBe('Now remove them from your iPhone');
  expect(two.it).toBe('them');
  expect(two.ask).toBe('Allow “Google Photos” to delete 2 videos?');
  expect(two.size).toBe(2_750_000_000);
  expect(doneWords([]).title).toBe('It is in the Google Photos trash.');
});

test('the start screen (v58) speaks the shared message, and the user deletes', async () => {
  expect(START.head).toBe('Free your phone.');
  expect(START.news).toBe('Your own YouTube channel doesn’t use your Google storage. Put it all there, private or unlisted.');
  expect(START.what).toBe('Videos Off My Phone moves your big videos from Google Photos to your own YouTube channel, then helps you delete them. Nothing is deleted without your yes.');
  expect(START.facts).toStrictEqual(['Free', 'Open source', 'No servers', 'No account with us', 'No ads']);
  expect(START.zero).toBe('Videos on your own YouTube channel don’t use your Google storage.');
  for (const t of Object.values(START).flat()) {
    expect(t).not.toMatch(/unlimited|count toward|forever|then deletes/i);
  }
  const m = JSON.parse(await readFile(new URL('../../extension/manifest.json', import.meta.url), 'utf8'));
  expect(m.description).toBe('Free your phone. Your own YouTube channel doesn\'t use your Google storage. Move big videos there, then delete them after your yes.');
  expect(m.description.length <= 132).toBeTruthy();
});

test('step 2 says it waits for Google Photos, never that it is comparing, when it cannot read it (29 Nov report)', () => {
  expect(PHOTOS_WAIT.head).toBe('Waiting for Google Photos.');
  expect(PHOTOS_WAIT.tile).toBe('Waiting');
  for (const t of Object.values(PHOTOS_WAIT)) expect(t).not.toMatch(/Comparing/);
  expect(PHOTOS_WAIT.shut).toMatch(/Open it in Chrome/);
  expect(PHOTOS_WAIT.signedOut).toMatch(/Sign in on the Google Photos tab/);
});

test('v59: the menu row uses the start screen words, and never an account name', () => {
  expect(`Google Photos: ${START.photosOk}`).toBe('Google Photos: open and signed in');
  expect(`Google Photos: ${START.photosShut}`).toBe('Google Photos: not open');
  expect(`Google Photos: ${PHOTOS_ROW.out}`).toBe('Google Photos: not signed in');
  expect(PHOTOS_ROW.outText).toBe('Sign in on the Google Photos tab, then try again.');
  expect(PHOTOS_ROW.shutLabel).toBe('Google Photos is not open.');
});

