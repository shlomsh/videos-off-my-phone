// The words the app shows while moving (lib/progress.js, ui/text.js): how far it got, how fast, how long is left,
// and the plain words for the rules' reasons and for errors. Each line is written out as the person reads it.
import { test, expect } from 'vitest';
import { progressLine } from '../../extension/lib/progress.js';
import { movingSub, halfNote, videoLeft, plainReason, plainError, isoLength, amountLine, timeLeft, sentLine, LANES, STOPPED } from '../../extension/ui/text.js';

// ---- the progress line over the whole queue

const base = { index: 2, count: 3, name: 'B.MOV', part: 0.5, bytes: 60e6, total: 120e6, sent: 60e6, seconds: 20 };
for (const [what, o, line] of [
  ['half way', {}, '50% · video 2 of 3: B.MOV 50% · 60 MB of 120 MB · 3.0 MB/s · about 20 s left'],
  ['in the first two seconds (no speed yet)', { seconds: 2 }, '50% · video 2 of 3: B.MOV 50% · 60 MB of 120 MB'],
  ['in the first second', { seconds: 1 }, '50% · video 2 of 3: B.MOV 50% · 60 MB of 120 MB'],
  ['just short of the end (never 100% before it is)', { bytes: 119.9e6 }, '99% · video 2 of 3: B.MOV 50% · 120 MB of 120 MB · 3.0 MB/s · about 1 s left'],
  ['at the end', { bytes: 120e6 }, '100% · video 2 of 3: B.MOV 50% · 120 MB of 120 MB · 3.0 MB/s'],
  ['past the end', { bytes: 130e6 }, '100% · video 2 of 3: B.MOV 50% · 130 MB of 120 MB · 3.0 MB/s'],
  ['a second short of a minute', { bytes: 61e6, sent: 20e6 }, '50% · video 2 of 3: B.MOV 50% · 61 MB of 120 MB · 1.0 MB/s · about 59 s left'],
  ['skipped videos, which count as done but not for the speed', { sent: 20e6 }, '50% · video 2 of 3: B.MOV 50% · 60 MB of 120 MB · 1.0 MB/s · about 1 min left'],
  ['in gigabytes', { bytes: 1e9, total: 2e9 }, '50% · video 2 of 3: B.MOV 50% · 1.00 GB of 2.00 GB · 3.0 MB/s · about 6 min left'],
  ['hours from the end', { bytes: 6e9, total: 60e9 }, '10% · video 2 of 3: B.MOV 50% · 6.00 GB of 60.00 GB · 3.0 MB/s · about 5.0 h left'],
  ['with nothing to send and no part', { bytes: 0, total: 0, part: undefined }, '0% · video 2 of 3: B.MOV · 0 MB of 0 MB · 3.0 MB/s'],
]) {
  test(`the progress line ${what}`, () => {
    expect(progressLine({ ...base, ...o })).toBe(line);
  });
}

// ---- the time left, the amount sent and the speed

for (const [what, o, line] of [
  ['half way', {}, 'About 20 seconds left.'],
  ['before the speed is known', { bytes: 0, sent: 0, seconds: 0 }, ''],
  ['at the end', { bytes: 120e6 }, ''],
  ['a few seconds from the end', { bytes: 111e6 }, 'A few seconds left.'],
  ['minutes from the end', { bytes: 0, total: 300e6 }, 'About 2 minutes left.'],
  ['hours from the end', { bytes: 6e9, total: 60e9 }, 'About 5.0 hours left.'],
]) {
  test(`the time left ${what}`, () => {
    expect(timeLeft({ ...base, ...o })).toBe(line);
  });
}

for (const [what, o, line] of [
  ['at 12 MB a second', { seconds: 5 }, '60 MB of 120 MB, 12 MB a second'],
  ['at 3 MB a second', {}, '60 MB of 120 MB, 3.0 MB a second'],
  ['before the speed is known', { seconds: 2 }, '60 MB of 120 MB'],
  ['under a megabyte', { bytes: 500e3, sent: 500e3, seconds: 0 }, 'under 1 MB of 120 MB'],
]) {
  test(`the sent line ${what}`, () => {
    expect(sentLine({ ...base, ...o })).toBe(line);
  });
}

for (const [what, o, line] of [
  ['half way', {}, '60 MB of 120 MB, 3.0 MB a second, about 20 seconds left'],
  ['before the speed is known', { seconds: 1 }, '60 MB of 120 MB'],
  ['at the end', { bytes: 120e6 }, '120 MB of 120 MB, 3.0 MB a second'],
]) {
  test(`the amount line ${what}`, () => {
    expect(amountLine({ ...base, ...o })).toBe(line);
  });
}

// ---- two at a time (E55, E56, E57)

for (const [what, o, line] of [
  ['two or more left', { left: 4, up: 2, total: 6, time: 'About 3 minutes left.' }, '2 at a time. 2 of 6 are on YouTube. About 3 minutes left.'],
  ['one did not arrive', { left: 3, up: 2, total: 6, fails: 1, time: 'About 3 minutes left.' }, '2 at a time. 2 of 6 are on YouTube. 1 did not arrive. About 3 minutes left.'],
  ['one is on YouTube, and no time is known', { left: 2, up: 1, total: 6, fails: 2 }, '2 at a time. 1 of 6 is on YouTube. 2 did not arrive.'],
  ['one is left', { left: 1, up: 5, total: 6, time: 'A few seconds left.' }, '5 of 6 are on YouTube. A few seconds left.'],
  ['none is left', { left: 0, up: 5, total: 6, fails: 1 }, '5 of 6 are on YouTube. 1 did not arrive.'],
]) {
  test(`the line under step 2 while moving, when ${what}`, () => {
    expect(movingSub(o)).toBe(line);
  });
}

for (const [n, note] of [[2, 'The 2 half-sent ones carry on where they stopped.'], [1, 'The half-sent one carries on where it stopped.'], [0, '']]) {
  test(`the stopped page's note for ${n} half sent`, () => {
    expect(halfNote(n)).toBe(note);
  });
}

test('the tile words of two at a time', () => {
  expect(LANES).toStrictEqual({ others: 'The others carry on', placed: 'Started in its place' });
});

test('the tile words of a half-sent one after Stop', () => {
  expect([STOPPED.tile, STOPPED.tileSub]).toStrictEqual(['Half sent', 'Carries on where it stopped']);
});

const NOW = 100_000;
for (const [what, o, words] of [
  ['from its own speed', { size: 1e9, part: 0.5, first: { at: NOW - 60_000, part: 0.25 } }, 'About 2 min left'],
  ['near its end', { size: 1e9, part: 0.99, first: { at: NOW - 60_000, part: 0.5 } }, 'Less than a minute left'],
  ['in its first seconds', { size: 1e9, part: 0.5, first: { at: NOW - 1000, part: 0.25 } }, ''],
  ['before it was first seen', { size: 1e9, part: 0.5, first: undefined }, ''],
  ['when it made no progress', { size: 1e9, part: 0.5, first: { at: NOW - 60_000, part: 0.5 } }, ''],
  ['when it is done', { size: 1e9, part: 1, first: { at: NOW - 60_000, part: 0.5 } }, ''],
  ['of no known size', { size: 0, part: 0.5, first: { at: NOW - 60_000, part: 0.25 } }, ''],
]) {
  test(`a tile's own time left ${what}`, () => {
    expect(videoLeft({ ...o, now: NOW })).toBe(words);
  });
}

// ---- plain words for the rules' reasons

for (const [reason, words] of [
  ['in a shared album (Trip)', 'It is in a shared album. Deleting it would take it out of that album for everyone.'],
  ['privacy is unlisted, not private', 'It is Unlisted on YouTube, but you chose Private. Set it back to Private in YouTube Studio, then check again.'],
  ['privacy is public, not unlisted', 'It is Public on YouTube, but you chose Unlisted. Set it back to Unlisted in YouTube Studio, then check again.'],
  ['privacy is unknown, not private', 'YouTube did not say who can watch it.'],
  ['privacy is unknown, not unlisted', 'YouTube did not say who can watch it.'],
  ['privacy is unknown, not public', 'YouTube did not say who can watch it.'],
  ['Length is different', 'Length is not the same on both sides. Keep the original.'],
  ['no finished upload on record', 'This app has no finished upload for it.'],
  ['not found on YouTube', 'YouTube does not list this video. Keep the original.'],
  ['the upload was interrupted, so its bytes were not fully checked', 'It was never checked from start to end.'],
  ['shared albums unknown', 'Google Photos did not say which albums it is in.'],
  ['resolution at YouTube not confirmed', 'YouTube has not confirmed the picture size.'],
  ['something new', 'something new.'],
  ['Something new!', 'Something new!'],
]) {
  test(`the reason "${reason}" in plain words`, () => {
    expect(plainReason(reason)).toBe(words);
  });
}

// ---- plain words for errors

for (const [message, title] of [
  ['YouTube: The user has exceeded the number of videos they may upload.', 'That is all YouTube takes for now.'],
  ['Lost the Google Photos tab. Keep one open at photos.google.com.', 'Google Photos did not answer properly.'],
  ['Google Photos did not answer properly. Try again in a moment.', 'Google Photos did not answer properly.'],
  ['Open photos.google.com in another tab first, then try again.', 'No Google Photos tab is open.'],
  ['Another Videos Off My Phone page is busy. Wait for it or close it.', 'Videos Off My Phone is busy in another tab.'],
  ['Three videos in a row did not upload.', 'Uploading stopped after 3 failures in a row.'],
  ['Google Photos changed its response format; stopping.', 'Google Photos has changed.'],
  ['The user did not approve access.', 'You are not signed in yet.'],
  ['Something odd', 'This did not work.'],
]) {
  test(`the error "${message}" has the title "${title}"`, () => {
    expect(plainError(message).title).toBe(title);
  });
}

// ---- YouTube's lengths

for (const [iso, ms] of [['PT1M3S', 63_000], ['PT5S', 5000], ['PT1H', 3_600_000], ['P1DT1S', 86_401_000], ['PT', null], ['P', null], ['bad', null], ['', null], [undefined, null]]) {
  test(`YouTube's length ${JSON.stringify(iso)} is ${ms} ms`, () => {
    expect(isoLength(iso)).toBe(ms);
  });
}
