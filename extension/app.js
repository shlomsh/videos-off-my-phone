import * as photos from './lib/photos.js';
import * as yt from './lib/youtube.js';
import { streamToSession, probeSession, StopError } from './lib/transfer.js';
import { getRecord, setRecord, removeRecord, allRecords, allMarks, setMark, dropKeeps, setTrash, allTrash, exclusive, forgetYouTubeStored, forgetYouTube, forgetAll, finishCounts } from './lib/records.js';
import { runQueue, putBackPlan } from './lib/queue.js';
import { trashOne, trashSeveral, movedReasons, lookAgain, openEnds } from './lib/trash.js';
import { CLIENT_ID, OPEN_SOURCE, PRIVACY_URL, STORE_BUILD } from './config.js';
import { askRemove, askFinish } from './ui/account.js';
import { askMove as askMoveDialog } from './ui/move.js';
import { h, icon as mark, button, link, picture, broken, draw, ask, askDelete, askDeleteMany, askChoice, ring } from './ui/dom.js';
import { gb, length, clock, day, count, sentLine, timeLeft, plainReason, plainError, isoLength, copiesStay, onlyCopies, PLAYER, READING, doneWords, initial, stoppedWords, STOPPED, BACK, START_INTRO, START_STEPS, stayWords, nextWords, STAYS, SHARED_DEL, halfNote, movingSub, LANES, PLACED_MS, videoLeft } from './ui/text.js';
import { allowPlayer, makePlayer, playInWindow, whyNotPlaying, makeClip, endClip } from './ui/player.js';
import { rowState, placeOf, shownPlace, gridPicks, stepTwoWords, gate, canCopy, factsFor, differs, stopTally } from './ui/rows.js';
import { VIS, visName, chosenVis, visibility } from './lib/gate.js';
import { GROUP } from './ui/text.js';
import { rangeKeys, pageKeys, applyTicks, boxOf, lassoKeys } from './ui/range.js';
import { matchUploads, toFind, relink } from './lib/refind.js';
import { originalLine } from './lib/meta.js';
import { ytProgress, keepHighest, progressWords, agoWords, checkedWords, isSlow, SLOW_NOTE, tabTitle, lowestPct, askEvery } from './ui/working.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const log = (m) => { $('log').textContent += `${clock()}  ${m}\n`; };
const say = (text) => { $('live').textContent = text; };
// While something is with YouTube and this page is open, it is asked again: every minute at first, then less often (askEvery).

// ---- state
let step = 1; // 1 choose, 2 move, 3 delete
let channel = null;
let restoring = true;
let signNote = null; // why the last sign-in did not work
let photosOpen = null;
let busy = null; // { kind, signal, abort, over }
let want = null; // set while work waits for a new sign-in
let notice = null; // { kind, title, text, action }
const videos = new Map(); // listed in this visit: key -> facts from Google Photos
let records = new Map();
const sel = new Set(); // ticked to move
const queued = new Set(); // Move was pressed in this visit, and it is not there yet
const whoFor = new Map(); // key -> who can watch it on YouTube, as chosen at the Move press in this visit
const metaFor = new Map(); // key -> { title, text }: its YouTube title and description text, as chosen at the Move press in this visit
let single = null; // the video this page was opened from
let pairing = null; // the two copies shown large, in step 2 or 3
let watching = null; // the one video shown large, in step 1 or 3
let said = null; // what the last answer did: { text, was, mini }, with Undo
let stamp = null; // the second after an answer in the player: { key, x, list, kind, next, timer }
let calmUntil = 0; // just after the moment, presses in the player are ignored, so a late second press never answers for the next video
const CALM = 500;
let sentBar = null; // the dark bar after "Send N to Delete" in the grid: { keys, size, seq }
let putBar = null; // the dark bar after "Put them back in Choose" in step 2: { keys, was (key -> the half-sent record it dropped), seq }
let plus = null; // the "+N" on the Delete pill, until the next press or Undo: { n, seq }
let backBar = null; // the dark bar in step 3 after "Back to Choose" (canvas v54): { keys, seq }
let seq = 0;
let groupBar = null; // the dark bar after a Shift-click or "Tick all on this page" in the grid (v57, canvas version 60): { keys, on, was (the keys ticked before), text, back, seq }
let pin = null; // the last tick clicked in the grid, where a Shift-click starts: { key, page, sort }
let delPin = null; // the same in the step 3 list: { key, page }
let shiftUsed = true; // Shift-click was used once: the tip is not shown any more (read at the start)
let cameFrom = null; // where the grid was: { page, y }
let page = 0;
let sort = 'big';
// list
let nextToken = null;
let started = false;
let items = 0;
let oldestRead = Infinity;
const thumbs = new Map();
const big = new Map();
// moving
let runKeys = []; // everything in the queue that runs, or ran last
let run = null; // key -> { text, part } while a queue runs
let progress = null;
let lastRun = null;
let stopBatch = null; // the videos moved together when Stop was pressed, while some wait: { keys, parts (YouTube held bytes of each half-sent key: [{ key, bytes }]) }
const failed = new Map();
// what YouTube said, in this visit only
const statuses = new Map();
const asked = new Set();
let askedAt = 0;
let askStarted = 0; // when the last question to YouTube went out
let asking = false;
let askFailed = false;
let fresher = 0; // counts each check before a delete, and each answer it writes: an older poll's answer is then dropped
const best = new Map(); // YouTube id -> the highest progress YouTube gave: { pct, leftMs }
const cameNew = new Set(); // keys seen with YouTube, or uploaded, in this visit: their arrival in Delete is news
let ytWaiting = false; // something of this channel is with YouTube (as last drawn)
let ytEvery = 60_000; // how often YouTube is asked about it now (as last drawn)
let liveShown = false; // the Move list with its live line is on screen
// deleting
let marks = new Map(); // key -> { decision: 'bare', at, taken }: to be deleted without a copy
let notes = new Map(); // what was sent to the trash, and whether it was cleared up
let pick = null; // the one video being deleted on its own
const picks = new Set(); // ticked to delete in the list, up to PER at a time
let many = null; // a delete of several under way: { n, index, went, stop }
let batch = null; // how the last delete of several ended: { t, went, n, at, name, why, byYou, out }
let trashed = null; // the last one that is in the trash: { fileName, size }
const trashedHere = []; // keys put in the trash in this visit, for the iPhone steps
const trashedInfo = new Map(); // key -> { fileName, size } of each one put in the trash in this visit
const putInTrash = (t) => { trashed = t; trashedInfo.set(t.key, { fileName: t.fileName, size: t.size }); if (!trashedHere.includes(t.key)) trashedHere.push(t.key); };
let opened = false; // the user went to look in the trash
let listNote = '';
let delPage = 0;
let delSeen = 0; // the last page looked at
const held = new Map();
const ready = new Set();
const details = new Map();
const place = new Map(); // videos not listed in this visit: their picture and length, or 'gone', or 'unknown'
let goneNote = '';
// finding moved videos on the channel again (v43)
let finding = null; // while it looks: { why: 'again' | 'refresh' | 'one', keys, at, found, missing }
const notFound = new Set(); // looked for in this visit, and not on the channel
let foundHere = 0; // found again in this visit
let findRetry = null; // the search that did not work, for Try again

// ---- helpers
async function photosTab() {
  const given = Number(params.get('tab'));
  const tabs = await chrome.tabs.query({ url: 'https://photos.google.com/*' });
  const tab = tabs.find((t) => t.id === given) ?? tabs[0];
  if (!tab) throw new StopError('Open photos.google.com in another tab first, then try again.');
  return tab.id;
}
async function watchPhotos() {
  const open = (await chrome.tabs.query({ url: 'https://photos.google.com/*' })).length > 0;
  if (open === photosOpen) return;
  photosOpen = open;
  render();
  settle();
}
const openPhotos = () => { notice = null; render(); return chrome.tabs.create({ url: 'https://photos.google.com/', active: false }).then(() => setTimeout(watchPhotos, 1500)); };

let giving = 0; // actions waiting for the reading of the library to stop
async function work(kind, name, task) {
  // Reading the library gives way to anything the user starts.
  // While it waits, no new reading starts (settle), so this action is not dropped.
  if (busy?.kind === 'list' && kind !== 'list') { giving += 1; try { busy.abort(); await busy.over; } finally { giving -= 1; } }
  if (busy) return;
  const ctl = new AbortController();
  let ended;
  busy = { kind, signal: ctl.signal, abort: () => ctl.abort(), over: new Promise((r) => { ended = r; }) };
  notice = null;
  log(`— ${name} —`);
  render();
  let wake = null;
  try {
    wake = await navigator.wakeLock?.request('screen').catch(() => null);
    await task(ctl.signal);
  } catch (e) {
    if (ctl.signal.aborted) log('Stopped.');
    else {
      log(`Stopped: ${e?.message ?? e}`);
      notice = plainError(e?.message ?? e);
      say(`${notice.title} ${notice.text}`);
    }
  } finally {
    wake?.release().catch(() => {});
    busy = null;
    want = null;
    ended();
    render();
    settle();
  }
}

function forgetAnswers() {
  statuses.clear(); asked.clear(); askedAt = 0; askFailed = false; best.clear(); cameNew.clear();
  held.clear(); ready.clear(); details.clear(); place.clear(); goneNote = '';
}

// ---- where the user is
function go(n) {
  if (n === 1 && lastRun && !run && !(lastRun.stopped || lastRun.halted)) lastRun = null;
  if (n !== step) { closePlayer(); if (!busy) notice = null; listNote = ''; }
  if (n === 3 && step !== 3) { trashed = null; plus = null; }
  dropStamp(); sentBar = null; putBar = null; backBar = null; groupBar = null;
  if (n !== 1) { askFailed = false; for (const [k, d] of details) if (!d) details.delete(k); } // what had no answer is asked again
  if (n !== 1 && !asking && Date.now() - askedAt > 60_000 && moved().some((x) => x.v.record.channel === channel?.id)) setTimeout(() => { if (!busy) askYouTube(); });
  watching = pairing = null;
  step = n;
  scrollTo(0, 0);
  render();
  settle();
  toMain();
}
const toMain = () => queueMicrotask(() => document.querySelector('main')?.focus({ preventScroll: true }));
/** Starts whatever is needed, when nothing else is going on. */
function settle() {
  if (!channel || notice || giving || (busy && busy.kind !== 'copy')) return;
  loadFacts();
  if (busy) return;
  if (step === 1 && !started && photosOpen) return goTo(0);
  const own = moved().filter((x) => x.v.record.channel === channel.id);
  const out = own.filter((x) => ['sent', 'proc'].includes(x.st.s));
  const waits = out.length > 0;
  const fresh = own.some((x) => x.st.s === 'sent' && !asked.has(x.v.record.id)); // listed since YouTube was asked
  // Never while a delete waits for its yes; never two questions at once (askYouTube keeps to one).
  if (!asking && !askFailed && !dialog && (fresh || waits && Date.now() - askedAt >= askGap(out))) askYouTube();
  if (step === 3 && photosOpen && unread().length && !lock()) readMarked();
}

/** How long to wait before asking YouTube again about these: by how long the youngest has been with it. */
const askGap = (rows) => askEvery(rows.map((x) => x.v.record?.at));

// ---- sign-in
const signInFresh = () => work('signin', 'Signing in', async () => {
  signNote = null;
  $('menu').hidePopover();
  try {
    const before = channel?.id;
    channel = await yt.signIn(CLIENT_ID);
    if (before !== channel.id) { forgetAnswers(); }
    log(`Signed in to "${channel.title}".`);
    say(`Signed in to ${channel.title}.`);
  } catch (e) {
    signNote = plainError(e.message);
    log(`Sign-in failed: ${e.message}`);
    say(signNote.title);
    return;
  }
  entered();
});
async function resumeSignIn() {
  try {
    await yt.signIn(CLIENT_ID, { keepChannel: true });
    want?.resolve();
  } catch (e) {
    log(`Sign-in failed: ${e.message}`);
    if (want) { want.problem = plainError(e.message); say(`Still paused. ${want.problem.title}`); render(); }
  }
}
// Renews silently. If Google will not, waits for the button instead of failing the video.
// Two uploads at a time (v56) share one pause: while it waits, the other one waits for it too.
// `sig` (else the work's own signal) ends the wait, so one upload can be stopped with the other.
const authFor = (signal) => async (force, sig = signal) => {
  // Just signed in: that token is fresh, so it is not renewed again at once.
  if (want) { await pausedUntil(want, sig); force = false; }
  try { return await yt.getToken(CLIENT_ID, force); } catch (e) { log(`Sign-in was not renewed automatically (${e.message}).`); }
  sig.throwIfAborted();
  if (!want) {
    let resolve;
    const signed = new Promise((r) => { resolve = r; });
    want = { resolve, problem: null, signed };
    say('Paused. Please sign in again.');
    render();
  }
  const w = want;
  await pausedUntil(w, sig);
  if (want === w) { want = null; render(); }
  return yt.getToken(CLIENT_ID, false);
};
/** Waits until the sign-in that `w` waits for is done, or until `sig` stops it. */
const pausedUntil = (w, sig) => new Promise((resolve, reject) => {
  if (sig.aborted) { reject(sig.reason); return; }
  const stop = () => reject(sig.reason);
  sig.addEventListener('abort', stop, { once: true });
  w.signed.then(() => { sig.removeEventListener('abort', stop); resolve(); });
});
function entered() {
  render();
  const key = params.get('key');
  const then = () => {
    if (channel && [...records.values()].some((r) => r.state === 'uploaded' && r.channel === channel.id)) askYouTube();
    if (key && !single) setTimeout(() => openSingle(key));
  };
  // Moved videos whose YouTube link was forgotten, or last found over 30 days ago: found on the channel first.
  const f = toFind(records, channel.id);
  // After the sign-in's own work has ended, so it can start.
  if (f.again.length || f.refresh.length) setTimeout(() => findAgain([...f.again, ...f.refresh], f.again.length ? 'again' : 'refresh').then(then));
  else then();
}

// ---- finding moved videos on the channel again (v43, matching as in v50)
/**
 * Looks for these moved videos among every upload of the channel. A record is linked only to the one
 * video it matched exactly; one that is not found keeps no YouTube link, so the gate refuses it.
 * Nothing is uploaded or deleted, at YouTube or in Google Photos. A failure changes no record.
 */
const findAgain = (keys, why) => work('find', 'Finding moved videos on YouTube', (signal) => exclusive(async () => {
  if (!channel) return;
  const ch = channel.id;
  finding = { why, keys, at: 0, found: new Set(), missing: new Set() };
  render();
  try {
    await yt.getToken(CLIENT_ID, false);
    const uploads = await yt.listUploads(CLIENT_ID, ch);
    signal.throwIfAborted();
    if (ch !== channel?.id) return;
    records = await allRecords();
    const want = new Set(keys);
    const taken = new Set([...records].filter(([k, r]) => !want.has(k) && r.id && r.channel === ch).map(([, r]) => r.id));
    const hit = matchUploads(keys.map((k) => [k, records.get(k)]).filter(([, r]) => r), uploads, { channelId: ch, taken });
    for (const key of keys) {
      signal.throwIfAborted();
      const r = await getRecord(key);
      if (r?.state === 'uploaded' && !r.deletedAt) {
        const id = hit.get(key);
        if (id) {
          await setRecord(key, relink(r, id, ch, new Date().toISOString()));
          finding.found.add(key); notFound.delete(key); foundHere += 1;
          log(`${r.fileName}: found on YouTube again.`);
        } else if (r.id && uploads.some((u) => u.id === r.id && !u.fileDetails?.fileSize)) {
          // Its own video is listed, but YouTube did not give its size: not known, so nothing changes.
          log(`${r.fileName}: YouTube did not give its size, so it was not checked again now.`);
        } else {
          // Not found exactly: whatever link it had is not kept, so it cannot be deleted here.
          if (r.id) await setRecord(key, forgetYouTube(new Map([[key, r]])).get(key));
          finding.missing.add(key); notFound.add(key);
          log(`${r.fileName}: not found on YouTube (${gb(r.size)}).`);
        }
      }
      finding.at += 1;
      records = await allRecords();
      render();
    }
  } catch (e) {
    // The 30-day check is quiet: it is tried again next time, and no record changed.
    if (why !== 'refresh' || signal.aborted) { if (!signal.aborted) findRetry = () => findAgain(keys, why).then(() => askYouTube()); throw e; }
    log(`Checking moved videos on YouTube again did not work: ${e?.message ?? e}`);
  } finally {
    finding = null;
    records = await allRecords();
  }
}));
/** "Look again" in the pair of one that was not found. */
const lookAgain1 = () => { const k = pairing; if (k) findAgain([k], 'one').then(() => askYouTube()); };
/** "Move to YouTube again": the normal Move for this one video, a new upload. Its old record goes only after the yes. */
async function moveAgain() {
  const key = pairing;
  const x = everything().find((y) => y.v.key === key);
  if (!x || x.st.s !== 'again' || !notFound.has(key)) return;
  await askMove([x], async () => {
    try { await exclusive(() => removeRecord(key)); } catch (e) { notice = plainError(e?.message ?? e); render(); return false; }
    log(`${x.v.fileName}: moved to YouTube again, as a new upload. Nothing was deleted anywhere.`);
    records = await allRecords();
    notFound.delete(key);
    if (!videos.has(key)) videos.set(key, { key, fileName: x.v.fileName, size: x.v.size, timestamp: x.v.timestamp, single: true });
    pairing = null;
    return true;
  });
}

// ---- the account menu
const TERMS = 'https://www.youtube.com/t/terms';
/** This build's version, from manifest.json; "test copy" outside the Web Store zip. */
const VERSION = `Version ${chrome.runtime.getManifest().version}${STORE_BUILD ? '' : ', test copy'}`;
const midWork = () => !!busy && busy.kind !== 'list';
/** A fresh page, signed out: nothing this visit learned from YouTube stays in memory. */
const freshStart = () => location.replace(`app.html${params.get('tab') ? `?tab=${encodeURIComponent(params.get('tab'))}` : ''}`);
/** Forgets the sign-in and the channel in this browser. The records stay. */
async function signOutNow() {
  if (midWork() || dialog) return;
  $('menu').hidePopover();
  let ok = false;
  await work('signout', 'Signing out', async () => { await yt.signOut(); ok = true; });
  if (ok) freshStart();
}
/** Google withdraws this app's access; then this Chrome forgets the YouTube side, or everything. */
async function removeAccess() {
  if (midWork() || dialog) return;
  $('menu').hidePopover();
  const moved = [...(await allRecords()).values()].filter((r) => r.state === 'uploaded').length;
  const out = movedOut();
  let revoked = false; // a second try after a failure does not ask Google again
  const act = async (forget) => {
    let why = 'Wait a moment, then try again.'; // also if the work could not start
    await work('revoke', 'Removing access', async () => {
      try {
        await exclusive(async () => {
          if (!revoked) { await yt.revoke(CLIENT_ID); revoked = true; log('Google removed this app’s access.'); }
          const n = forget ? await forgetAll() : await forgetYouTubeStored();
          log(forget ? `Forgot ${n} records.` : `Forgot the YouTube side of ${n} records.`);
          await yt.signOut();
        });
        why = null;
      } catch (e) {
        log(`Access not removed: ${e?.message ?? e}`);
        why = revoked ? 'Google removed the access, but this Chrome could not forget everything yet. Try again.'
          : /busy in another tab|another Videos Off My Phone page/i.test(e?.message ?? '') ? 'Videos Off My Phone is busy in another tab. Nothing was changed.'
            : 'Google did not confirm it, so nothing was changed. Try again.';
      }
    });
    return why;
  };
  dialog = true;
  let done = false;
  try { done = await askRemove({ moved, counter: out.total > 0 ? gb(out.total) : '', act }); } finally { dialog = false; }
  if (done) freshStart();
}
/** Test copy only: what to finish here before switching to the Web Store version. */
async function finishFirst() {
  if (dialog) return;
  $('menu').hidePopover();
  const counts = finishCounts(await allRecords());
  const out = movedOut();
  dialog = true;
  let show = false;
  try { show = await askFinish(counts, out.total > 0 ? gb(out.total) : ''); } finally { dialog = false; }
  if (show) { pairing = watching = null; go(3); }
}
const menuItem = (f, kind, name, text, onclick, off = '') => h('button', { type: 'button', class: 'mi', 'data-f': f, onclick, disabled: !!off, title: off || null }, mark(kind, 22), h('span', null, h('b', null, name), h('small', null, text)));

// ---- one video, opened from its page
const openSingle = (key) => work('one', 'Reading one video', async () => {
  const d = await photos.getDetails(await photosTab(), key);
  details.set(key, d);
  const twin = [...records].some(([k, r]) => k !== key && r.state === 'uploaded' && r.size === d.size && r.fileName === d.fileName);
  single = { key, twin };
  if (!videos.has(key)) videos.set(key, { key, fileName: d.fileName, timestamp: d.timestamp, size: d.size, original: d.original, single: true });
  if (!records.has(key) && d.original && !twin && !marks.has(key)) sel.add(key);
  const x = everything().find((y) => y.v.key === key);
  step = !x || x.p === 'choose' ? (x && decisionOf(x) ? 3 : 1) : x.p === 'youtube' ? 3 : 2;
  if (step > 1 && x.p !== 'choose') pairing = key;
});

// ---- list
async function readMore(signal, enough) {
  const tabId = await photosTab();
  const more = () => !started || nextToken !== null;
  if (!more() || enough()) return;
  for await (const p of photos.listVideos(tabId, signal, { from: nextToken })) {
    started = true;
    nextToken = p.next;
    items += p.scanned;
    oldestRead = p.oldest ?? oldestRead;
    for (const v of p.videos) {
      if (place.get(v.key) === 'gone') place.delete(v.key); // restored
      if (!videos.has(v.key) || videos.get(v.key).single) videos.set(v.key, v);
    }
    records = await allRecords();
    render();
    if (enough()) break;
  }
}
const goTo = (n, extra = 0) => {
  const from = items;
  return work('list', 'Reading videos', (signal) => readMore(signal, () => items - from >= extra && pile().filter((x) => x.v.listed).length >= (n + 1) * perPage()).finally(() => { page = n; }));
};
/** Marked in an earlier visit, and not read from the library yet in this one. */
const unread = () => [...marks].filter(([k]) => !videos.has(k) && !records.has(k)).map(([k]) => k);
const readMarked = () => work('list', 'Reading the marked videos', async (signal) => {
  const past = () => oldestRead < Math.min(...unread().map((k) => marks.get(k).taken ?? -Infinity)) - 3 * 86400_000;
  await readMore(signal, () => !unread().length || past());
  signal.throwIfAborted();
  // Not in the library any more: deleted, or in the trash.
  for (const k of unread()) await remember(k, null);
});
async function loadThumbs(list) {
  const need = list.map((x) => x.v).filter((v) => v.thumb && !thumbs.has(v.key));
  if (!need.length || !photosOpen) return;
  for (const v of need) thumbs.set(v.key, null);
  const got = await photos.getThumbnails(await photosTab(), need.map((v) => v.thumb), 'w384-h216-c');
  need.forEach((v, i) => thumbs.set(v.key, got[i]));
  render();
}

// ---- what there is to show
function everything() {
  const c = { run, paused: !!want, failed, channelId: channel?.id ?? null, asked, askFailed, statuses, held, ready };
  const out = [];
  const put = (v, listed) => {
    const full = { ...v, record: records.get(v.key) ?? null, listed };
    const st = rowState(full, c);
    const facts = ['yt', 'held'].includes(st.s) ? factsOf({ v: full, st }) : [];
    const p = placeOf(st, facts, { queued: queued.has(v.key), ready: ready.has(v.key), gone: place.get(v.key) === 'gone' });
    // Looked for on the channel in this visit, and not found: it needs the user (E37).
    const p1 = st.s === 'again' && notFound.has(v.key) ? 'look' : p;
    // After Stop, what is still ticked waits to continue in step 2: in step 1 it is a faded "Going to YouTube" tile.
    out.push({ v: full, st, p: shownPlace(p1, { queued: queued.has(v.key), ticked: sel.has(v.key), running: !!run?.has(v.key), marked: !full.record && marks.has(v.key) }) });
  };
  for (const v of videos.values()) put(v, true);
  // A record marked as deleted only counts again if Google Photos lists the video.
  for (const [key, r] of records) if (!videos.has(key) && !r.deletedAt) put({ key, fileName: r.fileName, size: r.size, timestamp: details.get(key)?.timestamp, ...(typeof place.get(key) === 'object' ? place.get(key) : {}) }, false);
  return out;
}
const bySize = (a, b) => (b.v.size ?? 0) - (a.v.size ?? 0);
/** Chosen for deleting without a copy. A video with any upload record never is. */
const decisionOf = (x) => (x.p === 'choose' && !x.v.record && marks.has(x.v.key) ? 'bare' : null);
const bareRows = (all = everything()) => all.filter((x) => decisionOf(x)).sort(bySize);
const onYouTube = (all = everything()) => all.filter((x) => x.p === 'youtube').sort(bySize);
/** Step 3: what is on YouTube first, then what has no copy. */
const delRows = (all = everything()) => [...onYouTube(all), ...bareRows(all)];
/** What step 3 holds, as its pill counts it. */
const delCount = (all = everything()) => onYouTube(all).length + [...marks].filter(([k]) => !records.has(k)).length;
/** The videos of the last move in this visit (v55): the last run, and what it was moved with before a Stop. Not kept over a reload. */
const thisMove = () => new Set([...runKeys, ...(stopBatch?.keys ?? [])]);
const moved = (all = everything()) => all.filter((x) => x.v.record?.state === 'uploaded');
const toCopy = (all = everything()) => all.filter((x) => x.p === 'choose' && !decisionOf(x));
function pile(all = everything()) { // step 1
  const by = sort !== 'new' ? (x) => x.v.size ?? 0 : (x) => x.v.timestamp ?? 0;
  const first = (x) => Number(x.v.key === single?.key);
  return toCopy(all).sort((a, b) => first(b) - first(a) || by(b) - by(a));
}
const ORDER = ['look', 'lost', 'moving', 'working', 'stays'];
/** Step 2: what needs you first. A video that is still ticked after a stop waits here (shownPlace), and is faded in step 1. */
function moveRows(all = everything()) {
  const at = (x) => (x.st.s === 'up' || x.st.s === 'pause' && run?.get(x.v.key)?.text !== 'waiting' ? -1 : runKeys.indexOf(x.v.key));
  // While moving (v56, E55): the two being sent come first, then what waits, then the rest.
  const order = run ? ['moving', ...ORDER.filter((p) => p !== 'moving')] : ORDER;
  return all.filter((x) => ORDER.includes(x.p))
    .sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p) || (a.p === 'moving' ? at(a) - at(b) : 0) || bySize(a, b));
}
const chosen = (all = everything()) => all.filter((x) => sel.has(x.v.key) && canCopy(x.st.s) && x.p !== 'lost' && !decisionOf(x));
/** What the two buttons in step 1 take: only the ticks shown there. What waits to continue goes on from step 2. */
const picked = (all = everything()) => gridPicks(all, sel, decisionOf);
// Kept elements keep their first click handler, so handlers look things up when clicked.
const sum = (list) => list.reduce((t, x) => t + (x.v.size ?? 0), 0);
const perPage = () => (innerWidth > 1180 ? 18 : 12);
/** YouTube has finished with it. Before that its picture is a grey stand-in and its player refuses. */
const ytReady = (video) => video?.status?.uploadStatus === 'processed' && video.processingDetails?.processingStatus === 'succeeded';
const ytThumb = (video) => {
  if (!ytReady(video)) return null;
  const t = video?.snippet?.thumbnails;
  const u = (t?.medium ?? t?.default)?.url;
  return /^https:\/\/i\d?\.ytimg\.com\//.test(u ?? '') && !broken.has(u) ? u : null;
};
const videoName = (key) => videos.get(key)?.fileName ?? records.get(key)?.fileName ?? notes.get(key)?.fileName ?? '';
const thumbOf = (key) => picture(thumbs.get(key) ?? ytThumb(statuses.get(records.get(key)?.id)));

// ---- 2. move to YouTube
const startMove = (only = null) => work('copy', 'Uploading to YouTube', (signal) => exclusive(async () => {
  const tabId = await photosTab();
  const getAuth = authFor(signal);
  const list = (only ? everything().filter((x) => only.includes(x.v.key) && canCopy(x.st.s)) : chosen()).sort(sort === 'new' ? (a, b) => (b.v.timestamp ?? 0) - (a.v.timestamp ?? 0) : bySize).map((x) => x.v);
  if (!list.length) return;
  putBar = null;
  if (!waiting(everything()).length) stopBatch = null; // a new start: nothing from an earlier Stop waits
  const byKey = new Map(list.map((v) => [v.key, v]));
  const total = list.reduce((n, v) => n + v.size, 0);
  const startedAt = Date.now();
  const lastText = new Map();
  // Two at a time (v56): what each one being sent has sent so far, and which of these are on YouTube.
  let before = 0; let sent = 0;
  const sending = new Map(); // key -> bytes of it so far
  const upHere = new Set();
  watching = pairing = null; closePlayer(); step = 2; scrollTo(0, 0); toMain();
  for (const v of list) { queued.add(v.key); sel.add(v.key); }
  runKeys = list.map((v) => v.key);
  run = new Map(list.map((v) => [v.key, { text: 'waiting' }]));
  for (const v of list) failed.delete(v.key);
  lastRun = null;
  progress = { count: list.length, bytes: 0, total, sent: 0, seconds: 0, up: 0, fails: 0 };
  render();
  // One bar for the whole batch: both uploads added up.
  const show = () => {
    const now = [...sending.values()].reduce((t, n) => t + n, 0);
    progress = { count: list.length, bytes: before + now, total, sent: sent + now, seconds: (Date.now() - startedAt) / 1000, up: upHere.size, fails: list.filter((v) => failed.has(v.key)).length };
    render();
  };
  let stop = null;
  try {
    await runQueue(runKeys, {
      channelId: channel.id,
      now: () => new Date().toISOString(),
      sizeOf: (key) => byKey.get(key)?.size ?? 0,
      getRecord,
      setRecord: async (k, r) => { await setRecord(k, r); records.set(k, r); if (r.state === 'uploaded') upHere.add(k); },
      getAuth,
      getDetails: (key) => photos.getDetails(tabId, key),
      probe: async (r, sig = signal) => probeSession({ sessionUri: r.sessionUri, size: r.size, token: await getAuth(false, sig), signal: sig }),
      privacyOf,
      metaOf: (key) => metaFor.get(key) ?? null,
      // Anything but one of the three is sent as Private.
      startSession: (d, privacy, meta) => yt.startSession(CLIENT_ID, yt.buildVideo({ ...d, privacy: VIS.includes(privacy) ? privacy : 'private', madeForKids: false, meta }), {
        size: d.size, type: /\.mov$/i.test(d.fileName) ? 'video/quicktime' : 'video/*',
      }),
      // The queue's signal: it stops this one when the other one stops both.
      stream: ({ details: d, key, sessionUri, from, onProgress, signal: sig = signal }) => streamToSession({
        size: d.size, from, signal: sig, sessionUri, getAuth: (force) => getAuth(force, sig), onProgress, getUrl: () => photos.getDownloadUrl(tabId, key),
      }),
    }, {
      signal,
      // In place of one that did not arrive (E56): its tile says so for a few seconds.
      onStart: (key, { inPlaceOf }) => {
        if (!inPlaceOf) return;
        run.set(key, { ...run.get(key), placed: Date.now() });
        setTimeout(render, PLACED_MS + 100);
      },
      onState: (key, text, part) => {
        const v = byKey.get(key);
        const ended = !['Preparing', 'Uploading'].includes(text);
        if (part !== undefined) sending.set(key, part * v.size);
        if (ended) {
          before += v.size; sent += sending.get(key) ?? 0; sending.delete(key);
          if (text.startsWith('Failed: ')) failed.set(key, text.slice(8));
          if (text === 'Already uploaded') upHere.add(key);
          run.delete(key);
        } else {
          // `first`: when its first part was confirmed, and how much it was then, for its own time left.
          const was = run.get(key);
          run.set(key, { ...was, text, part, first: was?.first ?? (part !== undefined ? { at: Date.now(), part } : undefined) });
        }
        if (part === undefined && lastText.get(key) !== text) { log(`${v.fileName}: ${text}`); lastText.set(key, text); }
        show();
      },
    });
  } catch (e) {
    stop = e;
    throw e;
  } finally {
    run = null;
    records = await allRecords();
    const up = list.filter((v) => records.get(v.key)?.state === 'uploaded');
    for (const v of up) cameNew.add(v.key);
    // What is left stays ticked. What did not arrive is tried again only when the user says so.
    for (const v of list) if (up.includes(v) || failed.has(v.key) || records.get(v.key)?.state === 'uncertain') { sel.delete(v.key); queued.delete(v.key); }
    lastRun = {
      total: list.length, up: up.length, fails: list.filter((v) => failed.has(v.key)).length,
      stopped: signal.aborted, halted: !!stop && !signal.aborted, pct: pct(),
    };
    // What waits after Stop is counted with what it was moved with ("2 of 6"), also after a Continue that stops again.
    if ((lastRun.stopped || lastRun.halted) && list.some((v) => sel.has(v.key) && queued.has(v.key))) {
      // Every one still half sent (two at a time: up to two), with what YouTube held of it when it stopped.
      const was = new Map((stopBatch?.parts ?? []).map((x) => [x.key, x.bytes]));
      const halves = list.filter((v) => records.get(v.key)?.state === 'sending').map((v) => ({ key: v.key, bytes: sending.get(v.key) ?? was.get(v.key) ?? 0 }));
      stopBatch = { keys: [...new Set([...(stopBatch?.keys ?? []), ...list.map((v) => v.key)])], parts: [...halves, ...(stopBatch?.parts ?? []).filter((x) => !byKey.has(x.key))] };
    }
    progress = null;
    log(`${up.length} of ${list.length} uploaded.`);
  }
  say(`${lastRun.up} of ${lastRun.total} uploaded.`);
  setTimeout(() => askYouTube());
}).finally(() => { run = null; }));
/** Who can watch it on YouTube: what was chosen at the Move press in this visit, else what its record says, else Private. */
const privacyOf = (key) => whoFor.get(key) ?? chosenVis(records.get(key));
const WHO = [
  { value: 'private', icon: 'lock', text: 'Only you. It plays only on YouTube itself.' },
  { value: 'unlisted', icon: 'open', text: 'Anyone with the link. Not in search.' },
  { value: 'public', icon: 'search', text: 'Anyone. It shows in YouTube search and on your channel.' },
];
const visIcon = (v) => WHO.find((o) => o.value === v)?.icon ?? 'yt';
/** The Move button in step 1: asks who can watch them, every time, then moves exactly the ones ticked when it was pressed. */
async function askMove(only = null, before = null) {
  if (dialog || run || (busy && busy.kind !== 'list')) return;
  sentBar = null;
  putBar = null;
  plus = null; // the "+N" goes at the next press
  render();
  // `only` (else what is ticked) is frozen now: exactly these move. `before` runs after the yes, and may still say no.
  const list = only ?? picked().move;
  const keys = list.map((x) => x.v.key);
  if (!keys.length) return;
  // In the order they are sent, so the example is the first one to go.
  const order = [...list].sort(sort === 'new' ? (a, b) => (b.v.timestamp ?? 0) - (a.v.timestamp ?? 0) : bySize).map((x) => x.v);
  dialog = true;
  let got;
  // v55 (E52): which of them are in a shared album, read as the upload reads them. The Move button waits for it a little.
  const albums = readShared(order.map((v) => v.key));
  try {
    const saved = (await chrome.storage.local.get(TITLE_SET).catch(() => ({})))[TITLE_SET] ?? {};
    got = await askMoveDialog({
      sub: (left) => `${count(left.length)}, ${gb(left.reduce((t, v) => t + (v.size ?? 0), 0))}.`,
      options: WHO.map((o) => ({ ...o, name: visName(o.value) })),
      first: 'private', // never remembered
      warn: { public: 'Anyone on the internet can find and watch them. Home videos often show people, faces and places.' },
      note: 'You choose each time you move. Once on YouTube, it cannot be changed here.',
      yes: (o, n) => `Move ${n} as ${o.name}`,
      group: 'Who can watch them',
      list: order, pic: thumbOf, saved,
      shared: albums.done, hold: SHARED_WAIT,
    });
  } finally { dialog = false; albums.stop(); }
  if (!got || run || (busy && busy.kind !== 'list')) return;
  keys.splice(0, keys.length, ...keys.filter((k) => got.keys.includes(k))); // only what is still in the box moves
  if (!keys.length) return;
  if (before && !await before()) return;
  const who = got.who;
  // Remembered in this Chrome for the next Move: the words and the box, nothing else.
  chrome.storage.local.set({ [TITLE_SET]: { words: got.setting.words, date: got.setting.date } }).catch(() => {});
  for (const k of keys) { whoFor.set(k, who); metaFor.set(k, { title: got.titles.get(k), text: got.text }); }
  log(`${count(keys.length)} to move as ${visName(who)}.`);
  startMove(keys);
}
const TITLE_SET = 'titleSetting'; // the last words and "Add the date taken" box at Move
const SHARED_WAIT = 5000; // the longest the Move button waits for the shared albums to be read
/**
 * Reads the videos' details from Google Photos with the call the upload makes, 3 at a time, kept in `details`
 * (v55, board E52). `done` gives the keys in a shared album, or null when any could not be read (then no line).
 */
function readShared(keys) {
  let stop = false; let i = 0;
  const found = new Set();
  const done = (async () => {
    const tabId = await photosTab();
    const one = async () => {
      while (!stop && i < keys.length) {
        const k = keys[i++];
        let d = details.get(k);
        if (!d) { d = await photos.getDetails(tabId, k); details.set(k, d); }
        if (!Array.isArray(d?.sharedAlbums)) throw new Error('shared albums unknown');
        if (d.sharedAlbums.length) found.add(k);
      }
    };
    await Promise.all([one(), one(), one()]);
    return stop ? null : found;
  })().catch((e) => { stop = true; log(`Shared albums not read: ${e?.message ?? e}`); return null; });
  return { done, stop: () => { stop = true; } };
}
const pct = () => (progress?.total ? Math.floor(Math.min(1, progress.bytes / progress.total) * 100) : 0);

// ---- ask YouTube what it has. The last answers stay until the new ones are here.
async function askYouTube(getAuth = () => yt.getToken(CLIENT_ID, false)) {
  if (asking || !channel) return;
  asking = true;
  askStarted = Date.now();
  askFailed = false;
  render();
  const ch = channel.id;
  const gen = fresher;
  const stale = () => ch !== channel?.id || gen !== fresher; // a check made since then knows better
  try {
    records = await allRecords();
    const ids = [...records].filter(([k, r]) => !r.deletedAt || videos.has(k)).map(([, r]) => r).filter((r) => r.state === 'uploaded' && r.id && r.channel === ch).map((r) => r.id);
    await getAuth(false);
    const found = ids.length ? await yt.getStatuses(CLIENT_ID, ids) : new Map();
    if (stale()) return;
    for (const id of ids) { asked.add(id); statuses.delete(id); }
    for (const [id, v] of found) { statuses.set(id, v); best.set(id, keepHighest(best.get(id), ytProgress(v))); }
    askedAt = Date.now();
    held.clear(); ready.clear();
    for (const [key, d] of details) if (d) judge(key); else details.delete(key);
    const states = everything().map((x) => x.st.s);
    log(`YouTube answered about ${ids.length}: ${states.filter((s) => ['yt', 'held'].includes(s)).length} confirmed, ${states.filter((s) => s === 'proc').length} still processing, ${states.filter((s) => s === 'stop').length} need attention.`);
  } catch (e) {
    if (stale()) return;
    askFailed = true;
    statuses.clear(); asked.clear(); held.clear(); ready.clear(); askedAt = 0;
    log(`YouTube could not be asked: ${e.message ?? e}`);
  } finally {
    asking = false;
    render();
    settle();
  }
}

// Asked for by the user, so it may stop for a sign-in.
const askAgain = () => work('ask', 'Asking YouTube', (signal) => askYouTube(authFor(signal)));

// ---- the facts about each copy
function judge(key) {
  const r = records.get(key);
  ready.delete(key); held.delete(key);
  if (!r || !asked.has(r.id)) return;
  const g = gate({ record: r, details: details.get(key), video: statuses.get(r.id), channelId: channel?.id });
  if (g === 'ready') ready.add(key); else if (g) held.set(key, g);
}
/** Where a moved video is that the list has not shown: further back, or gone. */
async function findPlace({ v }) {
  place.set(v.key, 'unknown');
  try {
    const tabId = await photosTab();
    const item = await photos.getItem(tabId, v.key);
    if (item) { place.set(v.key, item); return; }
    const d = details.get(v.key) ?? await photos.getDetails(tabId, v.key);
    details.set(v.key, d);
    const here = await photos.findInLibrary(tabId, [{ key: v.key, timestamp: d.timestamp }], undefined);
    if (!here.has(v.key)) { place.set(v.key, 'gone'); log(`${v.fileName} is not in the Google Photos library. It may be in the trash.`); }
  } catch (e) { log(`Could not look for ${v.fileName}: ${e.message}`); }
}
/** Confirmed on YouTube, and no longer in Google Photos: nothing is left to do. */
async function retire({ v }) {
  if (over.has(v.key)) return false;
  over.add(v.key);
  try {
    await exclusive(async () => { const r = await getRecord(v.key); await setRecord(v.key, { ...r, deletedAt: new Date().toISOString() }); });
    records = await allRecords();
    goneNote = `${count(over.size)} ${over.size === 1 ? 'is' : 'are'} confirmed on YouTube and already deleted in Google Photos, so ${over.size === 1 ? 'it is' : 'they are'} not shown any more.`;
    say(goneNote);
    return true;
  } catch (e) { log(`Not remembered: ${e.message}`); return false; }
}
const over = new Set();
let loading = false;
async function loadFacts() {
  if (loading) return;
  loading = true;
  try {
    while ((!busy || busy.kind === 'copy') && photosOpen && channel) {
      const list = everything().filter((x) => x.v.record);
      const cur = list.find((x) => x.v.key === pairing);
      const lost = [cur, ...list].find((y) => y && !videos.has(y.v.key) && !place.has(y.v.key));
      if (lost) { await findPlace(lost); render(); continue; }
      const over = !busy && list.find((y) => place.get(y.v.key) === 'gone' && y.st.s === 'yt' && details.get(y.v.key) && !differs(factsOf(y)).length);
      if (over && await retire(over)) { render(); continue; }
      const x = [cur, ...list.filter((y) => ['yt', 'held'].includes(y.st.s))].find((y) => y && !details.has(y.v.key));
      if (x) {
        details.set(x.v.key, null);
        try {
          details.set(x.v.key, await photos.getDetails(await photosTab(), x.v.key));
          judge(x.v.key);
        } catch (e) { log(`Could not read ${x.v.fileName}: ${e.message}`); if (e instanceof StopError) break; }
      } else if (cur?.v.thumb && !big.has(cur.v.key)) {
        big.set(cur.v.key, null);
        const [src] = await photos.getThumbnails(await photosTab(), [cur.v.thumb], 'w640-h360-c').catch(() => [null]);
        big.set(cur.v.key, src);
      } else break;
      render();
    }
  } finally { loading = false; }
}

const WORDS = { same: ['check', 'Same', 'c-ok'], fine: ['check', 'Fine', 'c-ok'], wait: ['clock', 'Not yet', 'c-q'], none: ['info', 'Not checked', 'c-q'], diff: ['fail', 'Different', 'c-stop'], shared: ['held', 'Shared', 'c-q'], nothere: ['fail', 'Not there', 'c-q'], unknown: ['info', 'Not known', 'c-q'], notfound: ['fail', 'Not found', 'c-q'], more: ['check', 'More private', 'c-ok'], asyou: ['check', 'As you chose', 'c-ok'] };
const word = (m) => WORDS[m] ?? WORDS.unknown; // a value this page does not know is never shown as fine
/** Who can watch the YouTube copy, as chosen and as YouTube last said: null while YouTube has not answered about it. */
const visOf = (v) => { const video = v.record?.id ? statuses.get(v.record.id) : null; return video ? visibility(v.record, video) : null; };
const factsOf = ({ v, st }) => factsFor(v, st, details.get(v.key) ?? null, statuses.get(v.record?.id));
const names = (list) => list.map((f, i) => (i ? f.name.toLowerCase() : f.name)).join(list.length === 2 ? ' and ' : ', ');
/** One short sentence about a video, for the pair. */
function verdict(x) {
  const { st, v, p } = x;
  const out = (kind, tone, title, why) => ({ kind, tone, title, why });
  const vis = visOf(v);
  // Made less private outside this app: never deleted, whatever else is true.
  if (vis?.way === 'less') return out('stop', 'c-stop', `It is ${visName(vis.actual)} on YouTube.`, `You chose ${visName(vis.chosen)}. It was changed outside this app, so it is not deleted.`);
  if (p === 'youtube') {
    // In a shared album (v58): every check passed; deleting it is asked with a warning about the album.
    const open = factsOf(x).filter((f) => !['same', 'fine', 'more', 'asyou', 'shared'].includes(f.m));
    if (!open.length && inShared(v.key)) return out('check', 'c-safe', 'Every check passed.', SHARED_DEL.tile);
    return open.length ? out('check', 'c-safe', 'Every check passed.', `${names(open)} ${open.length === 1 ? 'is' : 'are'} not checked.`)
      : out('check', 'c-safe', 'All the same.', [gb(v.size), Number.isFinite(v.timestamp) ? day(v.timestamp) : ''].filter(Boolean).join(', '));
  }
  if (lostOnYT(x)) return out('ask', 'c-wait', 'Not found on YouTube.', `No video on ${channel?.title ?? 'your channel'} is this file: ${v.fileName}, ${gb(v.size)}.`);
  if (p === 'look') {
    if (st.s === 'ask') return out('info', 'c-wait', 'Please look.', 'YouTube cannot say whether it arrived. If it is there, leave it.');
    if (st.s === 'stop') return out('fail', 'c-stop', 'Please look.', [st.word === 'Missing on YouTube' ? 'YouTube does not list this video.' : `${st.word}.`, st.ax].join(' '));
    const bad = differs(factsOf(x));
    return out('fail', 'c-stop', 'Please look.', `${names(bad)} ${bad.length === 1 ? 'is' : 'are'} not the same. Keep the original.`);
  }
  if (place.get(v.key) === 'gone') return out('info', 'c-wait', 'It is not in your Google Photos library.', 'It may be in the trash. Do not empty the trash before this copy is checked.');
  if (p === 'lost') return out('fail', 'c-stop', 'It did not arrive.', st.s === 'cut' ? 'The upload broke off. YouTube is asked before it is sent again.' : st.meta);
  if (p === 'moving') return out('clock', 'c-yt', 'Not yet.', st.s === 'pause' ? 'It waits for you to sign in.' : run?.has(v.key) ? 'It is on its way to YouTube.' : st.s === 'cut' ? STOPPED.half : STOPPED.waits);
  if (st.s === 'again') return out('info', 'c-wait', 'Moved before. Not found on YouTube yet.', 'It is not moved again, and it cannot be deleted here.');
  if (p === 'stays') return out('info', 'c-wait', 'It stays.', /start to end/.test(st.ax) ? 'The upload broke off, so it was never checked from start to end.' : /another channel/i.test(st.word) ? 'It is on another channel. Switch channel to check it.' : st.ax);
  if (st.s === 'proc') return out('clock', 'c-yt', 'Not yet.', 'YouTube is working on it. It moves on by itself.');
  if (st.s === 'sent') return askFailed && !asking ? out('info', 'c-wait', 'Not known now.', 'YouTube did not answer. Nothing is confirmed.') : out('clock', 'c-yt', 'Not yet.', 'It was sent. YouTube is asked about it next.');
  return details.has(v.key) && !details.get(v.key) && !loading ? out('info', 'c-wait', 'Not known now.', 'Google Photos did not give its facts.') : out('clock', 'c-yt', 'Not yet.', 'It is compared with Google Photos now.');
}

const clearUncertain = async () => {
  const x = everything().find((y) => y.v.key === pairing);
  if (x?.st.s !== 'ask') return;
  if (!await ask('Is it really not on YouTube?', `Only continue if YouTube Studio does not show “${x.v.fileName}”. It then goes back to step 1.`, 'It is not there')) return;
  await work('clear', 'Clearing one entry', async () => {
    await exclusive(() => removeRecord(x.v.key));
    records = await allRecords();
    pairing = null;
    if (x.v.size) sel.add(x.v.key);
  });
};

// ---- 3. delete
async function remember(key, mark) {
  if (mark) marks.set(key, mark); else marks.delete(key);
  try { await setMark(key, mark); } catch (e) { log(`Not remembered: ${e?.message ?? e}`); }
}
/** What should happen to a video: 'copy', 'bare', or null for nothing yet. Writes nothing to Google Photos. */
function decide(key, kind) {
  sel.delete(key);
  if (kind === 'copy') sel.add(key);
  if (kind === 'bare') delSeen = 0; else { if (pick === key) pick = null; picks.delete(key); }
  const mark = kind === 'bare' ? { decision: 'bare', at: new Date().toISOString(), taken: videos.get(key)?.timestamp } : null;
  if (mark || marks.has(key)) remember(key, mark);
}
/** A delete the user has to look at in the trash first: { key, ...entry }, or null. It survives a reload. */
function lock() {
  const [first] = openEnds(notes);
  return first ? { key: first[0], ...first[1] } : null;
}
const photosCalls = (tabId) => ({
  getDetails: async (key) => { const x = await photos.getDetails(tabId, key); details.set(key, x); return x; },
  libraryId: (k, at) => photos.libraryId(tabId, k, at),
  itemId: (k) => photos.itemId(tabId, k),
  trashList: () => photos.trashList(tabId),
});
/** What trashOne is given. heard(id, video) gets what the final YouTube check read. */
const trashCalls = (tabId, heard) => ({
  ...photosCalls(tabId),
  marked: async (k) => (await allMarks()).has(k),
  getRecord,
  getVideo: async (id) => { await yt.getToken(CLIENT_ID, false); const video = await askOne(id); heard(id, video); return video; },
  channelId: () => channel?.id ?? null,
  entries: allTrash,
  moveToTrash: (id) => photos.moveToTrash(tabId, id),
  setTrash, now: () => new Date().toISOString(), sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
});
/** Moves the one ticked video to the Google Photos trash, after the user confirmed it by name. */
let dialog = false;
async function trashIt() {
  if (dialog) return;
  sentBar = backBar = null;
  dialog = true;
  try { await trashNow(); } finally { dialog = false; }
}
const askOne = async (id) => (await yt.getStatuses(CLIENT_ID, [id])).get(id);
/** What was just read becomes what the lists show, so a video that fails goes back to step 2. */
function learn(key, d, video) {
  fresher += 1;
  const id = records.get(key)?.id;
  if (d) details.set(key, d);
  if (id) { asked.add(id); if (video) statuses.set(id, video); else statuses.delete(id); }
  judge(key);
}
/**
 * A moved video, read again from both sides. Throws why it may not be deleted; else gives { video: what YouTube said
 * just now, shared: whether Google Photos said just now that it is in a shared album }. A shared album does not stop
 * it here: the question then says so, and only a yes to that question lets trashOne take it (v58).
 */
async function checkCopy(key, duration, signal) {
  fresher += 1; // a poll already out does not overwrite this check
  const no = (why) => { throw new StopError(`Nothing was deleted. ${why}`); };
  const getAuth = authFor(signal);
  const record = await getRecord(key);
  const d = await photos.getDetails(await photosTab(), key);
  let video;
  try { await getAuth(false); video = await askOne(record.id); } catch (e) {
    signal.throwIfAborted();
    log(`YouTube could not be asked: ${e?.message ?? e}`);
    no('YouTube did not answer, so the copy could not be checked.');
  }
  signal.throwIfAborted();
  learn(key, d, video);
  const why = movedReasons({ record, details: d, video, channelId: channel?.id, duration, sharedOk: true });
  if (why.length) no(plainReason(why[0]));
  return { video, shared: d.sharedAlbums.length > 0 }; // a list here: unknown albums were refused above
}
/** It is gone from Google Photos on purpose. The record stays, so it is never offered again. */
async function remembered(key) {
  videos.delete(key);
  place.set(key, 'gone'); // also if the next line fails: it is never shown as still there
  try {
    const r = await getRecord(key);
    if (r?.state === 'uploaded') await setRecord(key, { ...r, deletedAt: new Date().toISOString() });
  } catch (e) { log(`Not remembered yet: ${e?.message ?? e}`); }
  records = await allRecords();
}
async function trashNow() {
  const x = delRows().find((y) => y.v.key === pick);
  if (!x || lock() || (busy && busy.kind !== 'list')) return;
  const { v } = x;
  const { key } = v;
  // Its kind is decided now, not from the caption.
  const record = await getRecord(key);
  const kind = record ? 'moved' : 'bare';
  const what = { key, fileName: v.fileName, size: v.size, duration: v.duration, kind };
  if (kind === 'moved' ? record.state !== 'uploaded' || x.p !== 'youtube' : x.p !== 'choose' || !(await allMarks()).has(key)) {
    records = await allRecords(); marks = await allMarks(); pick = null;
    notice = plainError('Nothing was deleted. It has changed since it was listed.');
    return render();
  }
  let checked = null; // what YouTube said in the check just made
  let shared = false; // in a shared album, as Google Photos said in that check: the question says so
  if (kind === 'moved') {
    let fine = false;
    await work('check', 'Checking the copy once more', async (signal) => { closePlayer(); ({ video: checked, shared } = await checkCopy(key, v.duration, signal)); fine = true; });
    if (!fine) { pick = null; pairing = null; return render(); }
    if (pick !== key) return;
  }
  // Who can watch it, from the check just made.
  const seen = kind === 'moved' ? visibility(record, checked) : null;
  if (seen && !['same', 'more'].includes(seen.way)) {
    pick = null;
    notice = plainError('Nothing was deleted. Who can watch it on YouTube is not what you chose.');
    return render();
  }
  const shownAs = visName(seen?.actual) ?? visName(seen?.chosen);
  const facts = [gb(v.size), Number.isFinite(v.timestamp) ? day(v.timestamp) : '', v.duration > 0 ? length(v.duration) : ''].filter(Boolean).join(', ');
  const ok = await askDelete('Delete it from Google Photos?', { pic: thumbOf(key), name: v.fileName, facts, copy: kind === 'moved' ? `On YouTube, ${shownAs}. Checked just now.` : 'It has no YouTube copy.', safe: kind === 'moved' },
    `${copiesStay(kind === 'moved' ? 1 : 0, 1)}It goes to the Google Photos trash, where you can restore it for 30 days. ${kind === 'moved' ? 'YouTube does not give back the original file.' : 'Then it is gone.'} ${shared ? `${SHARED_DEL.ask(1, 1)} ` : ''}${seen?.actual === 'public' ? 'Anyone can watch the YouTube copy. ' : ''}It can leave your iPhone too, when Google Photos syncs there.`, 'Delete from Google Photos');
  if (!ok || pick !== key || (busy && busy.kind !== 'list')) return;
  what.sharedOk = shared; // the yes was to a question that said so: only then may trashOne take one in a shared album
  await work('trash', 'Moving one video to the trash', () => exclusive(async () => {
    const tabId = await photosTab();
    closePlayer();
    listNote = '';
    pairing = watching = null; // the player is done with it
    render();
    let r;
    let last; // what the final check read
    try {
      r = await trashOne(what, trashCalls(tabId, (id, video) => { last = { video }; }));
    } finally {
      notes = await allTrash(); opened = false;
      pick = null;
      if (kind === 'moved') learn(key, details.get(key), last ? last.video : statuses.get(record.id));
    }
    if (r.state === 'trashed') {
      if (kind === 'moved') await remembered(key); else { await remember(key, null); videos.delete(key); }
      putInTrash(what);
    }
    log(`${what.fileName}: ${r.state === 'trashed' ? 'in the Google Photos trash, read back' : 'NOT confirmed'}.${r.extra ? ` ${r.extra} other items appeared in the trash.` : ''}${r.problem ? ` Google said: ${r.problem}` : ''}`);
    say(r.state === 'trashed' && !r.extra ? 'It is in the Google Photos trash.' : 'Look in the trash first.');
  }));
}
// ---- 3. delete several at once: one yes, then strictly one by one through trashOne
const ticked = (rows = delRows()) => rows.filter((x) => picks.has(x.v.key));
/** The delete button in the list: one ticked takes the path for one video, as before. */
async function deletePicked() {
  const list = ticked().slice(0, PER);
  if (list.length === 1) {
    const k = pick = list[0].v.key;
    await trashIt();
    if (pick !== k) picks.delete(k);
    return render();
  }
  if (list.length > 1) trashMany(list.map((x) => x.v.key));
}
async function trashMany(keys) {
  if (dialog) return;
  sentBar = backBar = null;
  dialog = true;
  try { await manyNow(keys); } finally { dialog = false; many = null; render(); }
}
/** Why an error stopped one video, in plain words, with no full stop. */
function reasonOf(e) {
  const m = String(e?.message ?? e ?? '');
  const p = plainError(m);
  return (/^Nothing was deleted\. /.test(m) ? m.slice(21) : p.title === 'This did not work.' ? m : p.title).replace(/\.$/, '');
}
/** "Nothing was deleted. Name: why." about one of several. */
const named = (e, name) => new StopError(`Nothing was deleted. ${name}: ${reasonOf(e)}.`);
/** Why it stopped at one, in a few plain words, with no full stop. */
function whyStopped(r) {
  if (r.why === 'unclear') return 'Google Photos did not confirm it at once';
  if (r.why === 'extra') return 'Other items went to the trash with it';
  return reasonOf(r.outcome?.error);
}
/** The yellow line under a delete of several that did not finish. */
function batchLine(b) {
  if (!b.byYou && !b.why) return '';
  const left = b.n - b.went.length - b.out;
  const rest = left ? ` ${left} ${left === 1 ? 'was' : 'were'} not deleted and ${left === 1 ? 'stays' : 'stay'} in the list.` : '';
  return b.byYou ? `You stopped.${rest}` : `Stopped at ${b.name}: ${b.why}.${rest}`;
}
async function manyNow(keys) {
  if (lock() || (busy && busy.kind !== 'list')) return;
  const rows = delRows();
  const list = keys.map((k) => rows.find((y) => y.v.key === k)).filter(Boolean);
  if (list.length < 2 || list.length !== keys.length || list.length > PER) return;
  const nope = (key, text) => { picks.delete(key); notice = plainError(`Nothing was deleted. ${text}`); render(); };
  // Each one is checked fresh, the same way as one video; if any fails, nothing opens.
  const items = [];
  const marked = await allMarks();
  for (const x of list) {
    const { v } = x;
    const record = await getRecord(v.key);
    const kind = record ? 'moved' : 'bare';
    if (kind === 'moved' ? record.state !== 'uploaded' || x.p !== 'youtube' : x.p !== 'choose' || !marked.has(v.key)) {
      records = await allRecords(); marks = await allMarks();
      return nope(v.key, `${v.fileName}: It has changed since it was listed.`);
    }
    items.push({ v, record, what: { key: v.key, fileName: v.fileName, size: v.size, duration: v.duration, kind } });
  }
  const moved = items.filter((i) => i.what.kind === 'moved');
  if (moved.length) {
    let fine = false;
    let at = null;
    many = { n: items.length, index: 0, went: 0, stop: false };
    await work('check', 'Checking the copies once more', async (signal) => {
      closePlayer();
      for (const i of moved) {
        at = i.v.key;
        try { ({ video: i.video, shared: i.shared } = await checkCopy(i.v.key, i.v.duration, signal)); } catch (e) { throw signal.aborted ? e : named(e, i.v.fileName); }
      }
      fine = true;
    });
    many = null;
    if (!fine) { if (at) picks.delete(at); pairing = null; return render(); }
  }
  for (const i of moved) {
    // Who can watch it, from the check just made.
    const seen = visibility(i.record, i.video);
    if (!['same', 'more'].includes(seen.way)) return nope(i.v.key, `${i.v.fileName}: Who can watch it on YouTube is not what you chose.`);
    i.shownAs = visName(seen.actual) ?? visName(seen.chosen);
  }
  if (!keys.every((k) => picks.has(k))) return;
  const n = items.length;
  const nBare = n - moved.length;
  const nShared = moved.filter((i) => i.shared).length;
  const rowsShown = items.map(({ v, what, shownAs, shared }) => ({
    pic: thumbOf(v.key), name: v.fileName, safe: what.kind === 'moved', shared: !!shared,
    facts: [gb(v.size), Number.isFinite(v.timestamp) ? day(v.timestamp) : '', v.duration > 0 ? length(v.duration) : ''].filter(Boolean).join(', '),
    copy: what.kind === 'moved' ? `On YouTube, ${shownAs}. Checked just now.` : 'It has no YouTube copy.',
  }));
  const ok = await askDeleteMany(`Delete these ${n} from Google Photos?`, rowsShown,
    `${copiesStay(moved.length, n)}They go to the Google Photos trash, where you can restore them for 30 days. ${onlyCopies(nBare)}${nShared ? `${SHARED_DEL.ask(nShared, n)} ` : ''}They are deleted one by one, and it stops at the first problem. They can leave your iPhone too, when Google Photos syncs there.`,
    `Delete ${n} from Google Photos`);
  if (!ok || !keys.every((k) => picks.has(k)) || (busy && busy.kind !== 'list')) return;
  for (const i of moved) i.what.sharedOk = i.shared === true; // each one only as that question said it
  many = { n, index: 0, went: 0, stop: false };
  await work('trash', `Moving ${n} videos to the trash`, () => exclusive(async () => {
    const tabId = await photosTab();
    closePlayer();
    listNote = '';
    pairing = null;
    render();
    const last = new Map(); // record id -> what the final check of that video read
    const byKey = new Map(items.map((i) => [i.v.key, i]));
    const r = await trashSeveral(items.map((i) => i.what), trashCalls(tabId, (id, video) => { last.set(id, video); }), {
      stopAsked: () => many.stop,
      onStart: (what, index) => { many.index = index; render(); },
      // Each result is recorded as for one video.
      onEach: async (what, out) => {
        const { key, kind } = what;
        const { record } = byKey.get(key);
        notes = await allTrash(); opened = false;
        picks.delete(key);
        if (kind === 'moved') learn(key, details.get(key), last.has(record.id) ? last.get(record.id) : statuses.get(record.id));
        if (out.state === 'trashed') {
          if (kind === 'moved') await remembered(key); else { await remember(key, null); videos.delete(key); }
          putInTrash(what);
          many.went += 1;
        }
        if (out.state === 'refused') log(`${what.fileName}: ${out.error?.message ?? out.error}`);
        else log(`${what.fileName}: ${out.state === 'trashed' ? 'in the Google Photos trash, read back' : 'NOT confirmed'}.${out.extra ? ` ${out.extra} other items appeared in the trash.` : ''}${out.problem ? ` Google said: ${out.problem}` : ''}`);
        render();
      },
    }).finally(() => picks.clear());
    const stopAt = r.at === null ? null : items[r.at].v;
    if (!r.went.length && r.why === 'refused') throw named(r.outcome.error, stopAt.fileName);
    batch = { t: r.went.length ? trashed : null, went: [...r.went], n, at: stopAt?.key ?? null, name: stopAt?.fileName ?? '', why: r.why && r.why !== 'asked' ? whyStopped(r) : '', byYou: r.why === 'asked', out: 0 };
    log(`${r.went.length} of ${n} in the Google Photos trash.`);
    say(lock() ? 'Look in the trash first.' : [`${r.went.length} ${r.went.length === 1 ? 'is' : 'are'} in the Google Photos trash.`, batchLine(batch)].filter(Boolean).join(' '));
  }));
}
/**
 * What this app moved to the Google Photos trash and read back, less what Google Photos lists again (restored).
 * It is not known whether the trash still counts toward storage, so nothing here says the space is free now.
 */
const MILES = [1, 2, 5, 10, 20, 50, 100, 200, 500]; // GB
function movedOut() {
  const out = [...notes].filter(([k, e]) => ['trashed', 'gone'].includes(e?.state) && !videos.has(k));
  const total = out.reduce((t, [, e]) => t + (e.size > 0 ? e.size : 0), 0);
  const next = MILES.find((m) => m * 1e9 > total) ?? null;
  const prev = (MILES.filter((m) => m * 1e9 <= total).pop() ?? 0) * 1e9;
  return {
    total, n: out.length, next,
    part: next ? (total - prev) / (next * 1e9 - prev) : 1,
    words: `${gb(total)} moved out of Google Photos by this app, ${count(out.length)}. Google Photos empties its trash after 30 days.`,
  };
}
/** The user has looked in the trash and came back: the list is read again. Changes nothing in Google Photos. */
function cameBack() {
  const l = lock();
  if (!l || !opened || busy || step !== 3 || document.hidden) return;
  opened = false;
  work('look', 'Reading the trash again', () => exclusive(async () => {
    const at = await lookAgain(l, photosCalls(await photosTab()));
    log(`${l.fileName}: looked again, ${at}.`);
    if (at === 'unclear') { say('It is still not certain.'); return; }
    const { key, ...entry } = l;
    await setTrash(key, { ...entry, state: at, seen: true });
    notes = await allTrash();
    if (at !== 'kept') { if (records.has(key)) await remembered(key); else { await remember(key, null); videos.delete(key); } }
    if (at === 'trashed') putInTrash({ key, fileName: l.fileName, size: l.size });
    if (batch?.at === key) { // the one a delete of several stopped at
      if (at === 'trashed' && !batch.went.some((w) => w.key === key)) batch.went.push({ key, fileName: l.fileName, size: l.size });
      if (at === 'gone') batch.out = 1;
      if (batch.went.length) batch.t = trashed;
      batch.at = null; // handled once
    }
    listNote = { kept: `${l.fileName} is still in Google Photos. Nothing was deleted.`, gone: `${l.fileName} is not in your library and not in the trash any more.` }[at] ?? '';
    say(listNote || 'It is in the Google Photos trash.');
  }));
}

// ---- the YouTube player. Only one at a time, kept in place while the page redraws.
let player = null; // { key, frame, why }
function closePlayer() { player = null; closeClip(); }
let clip = null; // the Google Photos copy: { key, box, why }
function closeClip() { endClip(clip?.box); clip = null; }
async function playClip(key, start = true) {
  closeClip();
  const mine = clip = { key, box: null, why: null };
  render();
  const give = (why) => { if (clip === mine) { closeClip(); clip = { key, box: null, why }; say(why); render(); } };
  try {
    const v = videos.get(key) ?? everything().find((x) => x.v.key === key)?.v;
    const url = v?.thumb ? await photos.getStream(await photosTab(), v.thumb) : null;
    if (clip !== mine) return;
    if (!url) return give(v?.thumb ? 'Google Photos has no preview of this one.' : 'Google Photos has not listed it yet.');
    const box = await makeClip(key, `Google Photos: ${v.fileName ?? 'video'}`, url, (m) => { log(`Preview of ${v.fileName ?? key}: ${m}`); give('It did not play here.'); }, start);
    if (clip !== mine) { endClip(box); return; }
    mine.box = box;
    render();
  } catch (e) {
    log(`Preview: ${e?.message ?? e}`);
    give('It did not play here.');
  }
}
function photosSide(v, start = true, tag = h('span', { class: 'tag' }, 'Google Photos')) {
  const mine = clip?.key === v.key ? clip : null;
  const key = { class: 'scr', 'data-key': `gp-${v.key}`, 'data-deep': true };
  if (mine?.box) return h('div', key, mine.box.isConnected ? h('div', { 'data-key': mine.box.dataset.key, 'data-keep': '' }) : mine.box, tag);
  return h('div', key, picture(big.get(v.key) ?? thumbs.get(v.key)), tag,
    mine?.why || (!v.thumb && (place.has(v.key) || photosOpen === false)) ? h('div', { class: 'ctl why2' }, h('span', null, mine?.why ?? (place.get(v.key) === 'gone' ? 'Not in your library. It may be in the trash.' : photosOpen === false ? 'No Google Photos tab is open.' : 'Google Photos gave no picture of it.')), link('txt', 'Open in Google Photos', `https://photos.google.com/photo/${v.key}`))
      : [h('button', { type: 'button', class: 'open', 'data-f': `gplay-${v.key}`, 'aria-label': 'Play the Google Photos copy', disabled: !!mine || !v.thumb, onclick: () => playClip(v.key, start) }, h('span', null, mark(mine || !v.thumb ? 'clock' : 'play', 28))), v.duration > 0 ? h('span', { class: 'len' }, length(v.duration)) : null]);
}
async function play(v) {
  const key = v.key;
  const allowed = allowPlayer(); // first, while the click still counts
  player = { key, frame: null, why: null };
  render();
  const still = () => player?.key === key;
  const give = (why) => { if (still()) { player = { key, frame: null, why }; say(why); render(); } };
  try {
    if (!await allowed) return give('Playing here needs your permission for YouTube.');
    const frame = await makePlayer(v.record.id, `YouTube player: ${v.fileName ?? 'video'}`, (code) => { log(`Player for ${v.fileName ?? key}: ${code}`); give(whyNotPlaying(code)); });
    if (!still()) return;
    frame.dataset.key = `player-${key}`;
    player.frame = frame;
    render();
  } catch (e) {
    log(`Player: ${e?.message ?? e}`);
    give(whyNotPlaying());
  }
}
// The real player must not leave the page while it plays, so a redraw is given a copy to compare with.
function youtubeSide(v, video, len) {
  const id = v.record?.id;
  const mine = player?.key === v.key ? player : null;
  const vis = video ? visibility(v.record, video) : null;
  const now = vis?.actual ?? null; // what YouTube says now; read only here
  const key = { class: 'scr', 'data-key': `yt-${v.key}`, 'data-deep': true };
  if (mine?.frame) return h('div', key, mine.frame.isConnected ? mine.frame.cloneNode(false) : mine.frame);
  return h('div', key, picture(ytThumb(video)),
    h('span', { class: `tag${vis?.way === 'less' ? ' bad' : ''}` }, mark(visIcon(now), 14), `YouTube${visName(now) ? `, ${visName(now)}` : ''}`),
    !id ? null : !ytReady(video) ? h('div', { class: 'ctl why2' }, h('span', null, !video ? 'YouTube has not answered about it.' : /^(failed|rejected|deleted)$/.test(video.status?.uploadStatus) ? 'YouTube cannot play this one.' : 'YouTube is still working on it.'))
      : now === 'private' && !mine ? h('div', { class: 'ctl why2' }, h('span', null, 'YouTube plays Private videos only on YouTube itself.'), h('button', { type: 'button', class: 'txt', 'data-f': 'playwin', onclick: () => playInWindow(id) }, 'Open on YouTube'))
      : mine?.why ? h('div', { class: 'ctl why2' }, h('span', null, mine.why), h('button', { type: 'button', class: 'txt', 'data-f': 'playwin', onclick: () => playInWindow(id) }, 'Open on YouTube'))
      : [h('button', { type: 'button', class: 'open', 'data-f': 'play', 'aria-label': 'Play the YouTube copy', disabled: !!mine, onclick: () => play(v) }, h('span', null, mark('play', 28))), len ? h('span', { class: 'len' }, len) : null]);
}

// ---- drawing
let drawing = false;
function render() {
  if (drawing) return;
  drawing = true;
  queueMicrotask(() => { drawing = false; paint(); });
}
function paint() {
  const all = everything();
  liveShown = false;
  paintBar(all);
  paintTitle(all);
  draw($('view'), !channel ? startView() : want && !run ? pausedCheck() : step === 1 ? chooseView(all) : step === 2 ? moveView(all) : deleteView(all));
  keepAboveFoot();
}
/** On a narrow window the footer sticks to the bottom: what gets the keyboard is scrolled into view above it, not under it. */
function keepAboveFoot() {
  const f = $('view').querySelector(':scope > .foot');
  const pad = f && getComputedStyle(f).position === 'sticky' ? `${Math.ceil(f.getBoundingClientRect().height) + 8}px` : '';
  if (document.documentElement.style.scrollPaddingBottom !== pad) document.documentElement.style.scrollPaddingBottom = pad;
}

const main = (key, cls, ...kids) => h('main', { class: `step ${['watch', 's2', 'aft'].includes(cls) ? cls : ''}`.trim(), id: 'main', tabindex: '-1', 'data-key': `m-${key}`, 'data-deep': true, style: cls === 'one' ? 'grid-template-rows:minmax(0,1fr)' : null }, kids);
const title = (text, sub, extra) => h('div', { class: 'ttl' }, h('h1', null, text), sub ? h('span', { class: 'mute' }, sub) : null, extra);
/** One main button. A grey one always has its reason beside it. */
function foot(left, f, text, onclick, { off = '', sec = false, warn = '' } = {}) {
  return h('footer', { class: 'foot' }, left, off || warn ? h('span', { class: 'why', id: 'why' }, off || warn) : null,
    button(f, `btn${sec ? ' sec' : ''}`, text, onclick, { disabled: !!off, 'aria-describedby': off ? 'why' : null }));
}
const note = (text) => (text ? h('span', { class: 'mute sm', style: 'max-width:62ch' }, text) : null);
const calm = (key, kind, tone, head, text, footer) => [main(key, 'one', h('div', { class: 'one' }, h('span', { class: tone }, mark(kind, 72)), h('h1', null, head), text ? h('p', { class: 'big' }, text) : null)), footer];
function noticeView() {
  const n = notice;
  const photosNext = n.action === 'photos' && photosOpen === false;
  // After a search on the channel that did not work, Try again searches again (once per press).
  const again = () => { const f = findRetry; findRetry = null; notice = null; render(); if (f) f(); else settle(); };
  return calm('notice', n.kind, n.kind === 'stop' ? 'c-stop' : 'mute', n.title, n.text,
    photosNext ? foot(null, 'n-photos', 'Open Google Photos', openPhotos) : foot(null, 'n-again', 'Try again', again));
}

const needs = (list) => list.filter((x) => ['look', 'lost'].includes(x.p)).length;
/** The tab title says how far it is, so it can be followed from another tab. */
function paintTitle(all) {
  const yt = channel ? all.filter((x) => x.v.record?.channel === channel.id && withYouTube(x)) : [];
  ytWaiting = yt.length > 0;
  ytEvery = channel ? askGap(all.filter((x) => x.v.record?.channel === channel.id && ['sent', 'proc'].includes(x.st.s))) : 60_000;
  for (const x of yt) if (x.st.s === 'proc') cameNew.add(x.v.key);
  const fresh = channel ? onYouTube(all).filter((x) => cameNew.has(x.v.key)) : [];
  if (step === 3) for (const x of fresh) cameNew.delete(x.v.key); // seen: Delete is open
  const text = tabTitle({
    upload: run && progress ? pct() : null, paused: !!want,
    ready: step === 3 ? 0 : fresh.length,
    youtube: yt.length, ytPct: lowestPct(yt.map(ytAt)),
  });
  if (document.title !== text) document.title = text;
}
const STEPS = ['Choose', 'Move to YouTube', 'Delete from Google Photos'];
const SHORT = ['Choose', 'To YouTube', 'Delete']; // on a narrow window (v52); the full name stays the title and the accessible name
function paintBar(all) {
  $('path').hidden = $('av').hidden = !channel;
  const n1 = toCopy(all).filter((x) => canCopy(x.st.s)).length;
  const rows2 = moveRows(all);
  const n2 = needs(rows2);
  const n3 = delCount(all);
  const subs = [
    busy?.kind === 'list' ? `${n1} so far` : started || n1 ? (n1 ? count(n1) : 'Nothing left') : 'Not read yet',
    run ? (want ? 'Paused' : `${pct()}%`) : finding ? `Finding ${finding.keys.length}` : n2 ? `${n2} ${n2 === 1 ? 'needs' : 'need'} you` : askFailed ? 'Not known now' : waiting(all).length ? 'Stopped' : rows2.some(withYouTube) ? 'YouTube working' : 'Nothing to do',
    busy?.kind === 'trash' ? 'Deleting' : lock() ? 'Look first' : finding ? `${n3} so far` : n3 ? count(n3) : trashed ? 'Nothing left' : 'Nothing yet',
  ];
  // Keyed, so the "+N" pops once when it appears, not again at each redraw. The current step is set on the
  // buttons already there first, so a step change does not draw them (and the chip) anew.
  const label = (i) => `Step ${i + 1}, ${STEPS[i]}, ${subs[i]}`;
  for (const b of $('path').querySelectorAll('button[data-f^="step-"]')) {
    const i = Number(b.dataset.f.slice(5)) - 1;
    b.setAttribute('aria-current', step === i + 1 ? 'step' : 'false');
    b.setAttribute('aria-label', label(i));
  }
  draw($('path'), STEPS.map((name, i) => h('li', { 'data-key': `p${i}`, 'data-deep': true }, h('button', { type: 'button', 'aria-current': step === i + 1 ? 'step' : 'false', 'aria-label': label(i), title: name, 'data-f': `step-${i + 1}`, 'data-key': 'b', 'data-deep': true, onclick: () => go(i + 1) },
    h('span', { class: 'num', 'aria-hidden': 'true' }, String(i + 1)), h('span', null, h('b', null, h('span', { class: 'nl' }, name), h('span', { class: 'ns' }, SHORT[i])), h('small', null, subs[i])),
    i === 2 && plus ? h('em', { class: 'plus', 'aria-hidden': 'true', 'data-key': `plus-${plus.seq}` }, `+${plus.n}`) : null))));
  if (channel) {
    $('av').textContent = initial(channel.title) || '?';
    $('av').title = `${channel.title}, signed in`;
    $('av').setAttribute('aria-label', `${channel.title}, signed in. Account menu`);
  }
  const out = movedOut();
  const won = $('won');
  won.hidden = !channel || !(out.total > 0);
  won.title = out.words;
  won.setAttribute('aria-label', out.words);
  draw(won, won.hidden ? [] : [ring(24, 9, 3, out.part), h('span', null, h('b', null, gb(out.total)), h('small', null, 'moved out'))]);
  const off = midWork() ? 'Wait until the work is done.' : '';
  draw($('account'), channel ? [
    h('div', { class: 'who1' }, h('span', { class: 'av big', 'aria-hidden': 'true' }, $('av').textContent), h('span', { class: 'stack g4' }, h('strong', null, channel.title), h('span', { class: 'sm mute' }, 'Signed in to YouTube'),
      h('span', null, button('switch', 'btn sec sml', 'Switch channel', signInFresh, { disabled: !!off, title: off ? 'You can switch when the work is done' : null })))),
    signNote ? h('p', { class: 'why' }, signNote.title) : null,
    menuItem('signout', 'out', 'Sign out', 'Your list stays in this Chrome. Sign in again any time.', signOutNow, off),
    menuItem('revoke', 'no', 'Remove access', 'Google stops this app from using your channel.', removeAccess, off),
    STORE_BUILD ? null : [h('hr'), menuItem('finish', 'lib', 'Switching to the Web Store version?', 'What to finish here first. Only in this test copy.', finishFirst)],
    h('div', { class: 'pl sm' }, link('lnk', 'Privacy policy', PRIVACY_URL), ' · ', link('lnk', 'YouTube Terms of Service', TERMS)),
    h('p', { class: 'appver', 'data-f': 'version' }, VERSION),
  ] : []);
}

function startView() {
  return h('main', { class: 'one hello', id: 'main', tabindex: '-1', 'data-key': 'm-start', 'data-deep': true },
    OPEN_SOURCE ? h('span', { class: 'free' }, 'Free and open source') : null,
    h('h1', null, 'YouTube storage doesn’t count toward your Google storage.'),
    quotaPicture(),
    h('p', { class: 'big' }, START_INTRO),
    h('ol', { class: 'three' }, START_STEPS.map((t, i) => h('li', null, h('span', { class: 'num' }, String(i + 1)), h('span', null, t)))),
    signNote ? h('p', { class: 'why', role: 'alert' }, h('span', null, `${signNote.title} ${signNote.text}`), h('button', { type: 'button', class: 'txt', popovertarget: 'menu' }, 'Details')) : null,
    button('signin', 'btn', busy?.kind === 'signin' ? 'Continue in Google’s window…' : 'Sign in to YouTube', signInFresh, { disabled: !!busy, style: 'min-height:56px;min-width:280px;font-size:18px' }),
    restoring && !busy ? h('p', { class: 'sm mute', role: 'status' }, 'Signing you in quietly…') : null,
    h('p', { class: 'sm mute' }, 'Google asks for two permissions: tick both. You choose who can watch: only you, people with the link, or everyone. Deleting moves a video to the Google Photos trash, where you can restore it for 30 days. No ads, no account with us, no server of ours.'),
    h('p', { class: 'sm mute' }, 'By signing in you agree to the ', link('', 'YouTube Terms of Service', TERMS), '. ', link('', 'Privacy policy', PRIVACY_URL), '.'),
    h('p', { class: 'tm' }, 'Google Photos and YouTube are trademarks of Google LLC. This app is not made or endorsed by Google. ', h('span', { 'data-f': 'version' }, `${VERSION}.`)));
}
/** Gmail, Drive and Photos share the Google storage; the YouTube channel is outside it. Plain colours, no logos. */
function quotaPicture() {
  return h('div', { class: 'quota', role: 'img', 'aria-label': 'Your Google storage is shared by Gmail, Google Drive and Google Photos. YouTube is not part of it.' },
    h('div', { class: 'qbox' }, h('span', { class: 'sm mute' }, 'Your Google storage, 15 GB free'),
      h('div', { class: 'qbar', 'aria-hidden': 'true' }, h('i', { class: 'qg' }, 'Gmail'), h('i', { class: 'qd' }, 'Drive'), h('i', { class: 'qp' }, 'Photos'))),
    h('span', { class: 'qarr', 'aria-hidden': 'true' }, '→'),
    h('div', { class: 'qbox qyt' }, h('span', { class: 'sm mute' }, 'Your YouTube channel'), h('strong', null, 'Not part of it')));
}

function pausedCheck() {
  return calm('paused', 'pause', 'c-wait', want.problem ? `Still paused. ${want.problem.title}` : 'Paused. Please sign in again.', `${want.problem ? `${want.problem.text} ` : ''}Use the same channel: ${channel.title}. Nothing is confirmed right now.`, foot(note('It carries on as soon as you are signed in.'), 'resume', 'Sign in to YouTube', resumeSignIn));
}

// ---- step 1
/** Where a listed video is if not here: shown faded in the grid with these words, and never ticked. */
function awayOf(x) {
  if (!x.v.listed) return '';
  if (decisionOf(x)) return 'In Delete, no copy';
  if (x.p === 'youtube') return 'In Delete';
  return stepTwoWords(x.p, x.st);
}
/** The grid: what can be chosen, with the videos already in Move to YouTube or in Delete among them, faded. */
function gridList(all = everything()) {
  const by = sort !== 'new' ? (x) => x.v.size ?? 0 : (x) => x.v.timestamp ?? 0;
  const first = (x) => Number(x.v.key === single?.key);
  const away = all.filter((x) => awayOf(x));
  return [...toCopy(all), ...away].sort((a, b) => first(b) - first(a) || by(b) - by(a));
}
/** A faded video opens where it is now. */
function openAway(key) {
  const x = everything().find((y) => y.v.key === key);
  if (!x || !awayOf(x)) return render();
  if (decisionOf(x)) { go(3); watch(key); } else { go(x.p === 'youtube' ? 3 : 2); pair(key); }
}
/** "Send N to Delete, no copy": marks the ticked ones as the player's Skip does. Nothing is deleted. */
function sendPicked() {
  if (dialog) return;
  const list = picked().send.filter((x) => !queued.has(x.v.key)); // frozen now: exactly these; never one that waits to continue
  if (!list.length) return;
  const keys = list.map((x) => x.v.key);
  for (const k of keys) decide(k, 'bare');
  seq += 1;
  sentBar = { keys, size: sum(list), seq };
  groupBar = null;
  plus = { n: keys.length, seq };
  log(`${count(keys.length)} sent to Delete with no YouTube copy.`);
  render();
  focusOn('undosend'); // the bar's Undo, not the top of the page
}
/** Puts the keyboard on a control once the page is drawn, if it is there and can be used. */
const focusOn = (f) => queueMicrotask(() => { const b = document.querySelector(`[data-f="${CSS.escape(f)}"]`); if (b && !b.disabled) b.focus({ preventScroll: true }); });
/** Puts back the same ticks. */
function undoSend() {
  const b = sentBar;
  if (!b) return;
  for (const k of b.keys) if (marks.has(k) && !records.has(k)) decide(k, !b.ticks || b.ticks.has(k) ? 'copy' : null); // the ticks as they were
  sentBar = null;
  plus = null;
  render();
  focusOn('senddel');
}
/** "Go to Delete" on that bar: the bar stays in step 3, so its Undo is still there (canvas v54). */
function goDelete() {
  const b = sentBar;
  go(3);
  if (b) { sentBar = b; render(); focusOn('undosend'); }
}
// ---- choosing many at once (v57, canvas version 60): Shift-click, Shift+Space and "Tick all on this page"
/** A video in the grid that can be ticked: not faded, and it can be moved. */
const canTick = (x) => !awayOf(x) && canCopy(x.st.s);
/** The page in view as it is now, in screen order: looked up when clicked, as kept elements keep their first handler. */
const gridPage = () => gridList().slice(page * perPage(), (page + 1) * perPage()).map((x) => ({ key: x.v.key, can: canTick(x), size: x.v.size ?? 0 }));
const SHIFT_TIP = 'shiftUsed'; // set once Shift-click was used: the tip is not shown again
/** Shift-click, or a drag, was used once: the tip goes, and is remembered. */
const usedGroup = () => { if (!shiftUsed) { shiftUsed = true; chrome.storage.local.set({ [SHIFT_TIP]: true }).catch(() => {}); } };
/** A plain click on a tick in the grid, by mouse or keyboard (Space). With Cmd, Ctrl or Shift, modClick takes it first. */
function tickClick(e, key) {
  if (e.target.checked) sel.add(key); else sel.delete(key);
  pin = { key, page, sort };
  sentBar = groupBar = null;
  plus = null;
  render();
}
/** Shift-click: false when there is no range, and it is a single click. */
function tickRange(key) {
  const list = gridPage();
  const from = pin?.page === page && pin.sort === sort ? pin.key : null;
  const keys = rangeKeys(list, from, key);
  if (!keys) return false;
  const on = sel.has(from); // the first one's state, the clicked one included
  const size = (k) => list.find((x) => x.key === k).size;
  pin = { key, page, sort };
  groupTick(keys, on, GROUP.range(keys.length, on, size(keys[0]), size(keys.at(-1))), `tick-${key}`);
  usedGroup();
  return true;
}
/** "Tick all on this page", or "Untick all on this page" when every one that can be ticked is. */
function tickPage() {
  const keys = pageKeys(gridPage());
  if (!keys.length) return;
  const on = !keys.every((k) => sel.has(k));
  groupTick(keys, on, GROUP.page(keys.length, on), 'tickpage');
}
/** Ticks or unticks these, with the dark bar and its Undo. The keyboard stays where it was. */
function groupTick(keys, on, text, back) {
  const was = new Set(keys.filter((k) => sel.has(k)));
  const next = applyTicks(sel, keys, on);
  for (const k of keys) if (next.has(k)) sel.add(k); else sel.delete(k);
  seq += 1;
  groupBar = { keys, on, was, text, back, seq };
  sentBar = null;
  plus = null;
  render();
}
/** Undo on that bar: the ticks as they were, for the ones that can still be ticked. */
function undoGroup() {
  const g = groupBar;
  groupBar = null;
  if (!g) return;
  const can = new Set(gridList().filter(canTick).map((x) => x.v.key));
  for (const k of g.keys) if (can.has(k)) { if (g.was.has(k)) sel.add(k); else sel.delete(k); }
  render();
  if (g.back) focusOn(g.back);
}
/**
 * "Back to Choose" / "Put N back in Choose" (canvas v54): videos with no YouTube copy leave Delete and are
 * in Choose again, unticked. Videos on YouTube are not touched. Nothing is written to Google Photos.
 */
function backToChoose(keys) {
  const list = keys.filter((k) => marks.has(k) && !records.has(k));
  if (!list.length) return;
  for (const k of list) decide(k, null);
  sentBar = null;
  seq += 1;
  backBar = { keys: list, seq };
  log(`${count(list.length)} put back in Choose.`);
  say(BACK.bar(list.length));
}
/** Undo on that bar: the same videos are in Delete again, unless one was ticked or moved since. */
function undoBackToChoose() {
  const b = backBar;
  backBar = null;
  if (!b) return;
  for (const k of b.keys) if (!marks.has(k) && !records.has(k) && !sel.has(k)) decide(k, 'bare');
  render();
  focusOn('send');
}
/** The bar above step 3's footer: after Back to Choose, or the grid's send bar kept by "Go to Delete". */
function delSnack() {
  const b = backBar ?? sentBar;
  return h('div', { class: 'snackbox', role: 'status', 'data-key': 'dsnackbox', 'data-deep': true }, b ? h('div', { class: 'snack', 'data-key': `dsnack-${backBar ? 'b' : 's'}${b.seq}`, 'data-deep': true }, mark('check', 20),
    h('span', null, backBar ? BACK.bar(b.keys.length) : `${b.keys.length} sent to Delete with no YouTube copy, ${gb(b.size)}. Nothing is deleted yet.`),
    backBar ? button('undobare', 'txt', 'Undo', undoBackToChoose) : button('undosend', 'txt', 'Undo', undoSend)) : null);
}
function chooseView(all) {
  if (notice && !lastRun?.halted) return noticeView();
  const list = pile(all);
  const reading = busy?.kind === 'list' || busy?.kind === 'one';
  if (photosOpen === false && !list.length) return calm('nophotos', 'lib', 'mute', 'Open Google Photos first.', 'It opens in its own tab. Keep that tab open while you use this page.', foot(null, 'photos', 'Open Google Photos', openPhotos));
  // Right after an answer the video is held for a moment, though it has left the list.
  if (stamp && stamp.key === watching) return watchView(stamp.x, stamp.list);
  const seen = watching && list.find((x) => x.v.key === watching);
  if (seen) return watchView(seen, list);
  const more = !started || nextToken !== null;
  if (started && !list.length && !reading && !sentBar) { // with the bar up, the grid stays, so Undo is there
    return more ? calm('none', 'search', 'mute', `No videos in the newest ${items.toLocaleString()} items.`, 'There may be some further back.', foot(null, 'keep', 'Keep reading', () => goTo(0)))
      : calm('none', 'check', 'mute', 'No videos left to choose.', 'Your whole library was read.', foot(null, 'tomove', 'Go to Move to YouTube', () => go(2)));
  }
  const grid = gridList(all);
  const per = perPage();
  const pages = Math.max(1, Math.ceil(grid.length / per));
  page = Math.min(page, pages - 1);
  const shown = grid.slice(page * per, (page + 1) * per);
  loadThumbs(shown).catch(() => {}); // pictures are optional
  const { move: ticked, send } = picked(all); // the same ticks for both buttons, so their counts agree
  const bare = send.filter((x) => !queued.has(x.v.key)); // what Send to Delete takes
  const away = ticked.filter((x) => !shown.some((y) => y.v.key === x.v.key)).length;
  const last = page + 1 >= pages;
  const x = single && list.find((y) => y.v.key === single.key);
  const twin = single?.twin && x && !sel.has(x.v.key) ? 'A video with the same name and size was already moved, so the first one is not ticked.' : '';
  const hints = [twin, away ? `${away} of them ${away === 1 ? 'is' : 'are'} on another page.` : '', ticked.length > 90 ? 'YouTube takes about 100 a day, so this may stop partway.' : ''].filter(Boolean).join(' ');
  const where = reading ? `${count(list.length)} so far. You can start ticking.` : `Page ${page + 1} of ${pages}${more ? '+' : ''}, ${more ? `newest ${items.toLocaleString()} items` : 'whole library'}`;
  const turn = (f, label, sign, off, fn) => h('button', { type: 'button', class: 'ib', 'data-f': f, 'aria-label': label, disabled: off, onclick: () => { sentBar = groupBar = null; fn(); } }, mark(sign, 20));
  const noPhotos = photosOpen === false;
  const offMove = run ? 'Wait until uploading has finished.' : ticked.length ? (busy && !reading ? 'Wait a moment.' : '') : 'Tick at least one video first.';
  const offSend = bare.length ? '' : 'Tick at least one video first.';
  // One reason beside the buttons; a grey button always points at it, so it is there whenever one is grey.
  const why = !ticked.length ? 'Tick at least one video first.' : noPhotos ? 'No Google Photos tab is open.' : offMove || offSend;
  const b = sentBar;
  if (groupBar && groupBar.keys.some((k) => sel.has(k) !== groupBar.on)) groupBar = null; // the ticks changed since
  const g = groupBar;
  const can = shown.filter(canTick).map((y) => y.v.key);
  const tip = !shiftUsed && ticked.length <= 1 ? GROUP.tip : '';
  return [
    main('copy', '', title(reading ? 'Reading your videos…' : 'Which videos should leave?', tip, [can.length > 1 ? button('tickpage', 'txt all', GROUP.all(can.every((k) => sel.has(k))), tickPage) : null, h('label', { class: 'f' }, 'Show ', h('select', { 'data-f': 'sort', onchange: (e) => { sort = e.target.value; page = 0; sentBar = groupBar = null; render(); } }, h('option', { value: 'big', selected: sort === 'big' }, 'Largest first'), h('option', { value: 'new', selected: sort === 'new' }, 'Newest first')))]),
      h('ul', { class: 'grid', 'data-key': 'grid', 'data-deep': true }, shown.map((y) => (awayOf(y) ? awayTile(y) : tile(y))), reading && shown.length < per ? Array.from({ length: Math.min(per - shown.length, 6) }, () => h('li', { 'aria-hidden': 'true' }, h('div', { class: 'skel' }))) : null)),
    // Keyed, so the bar is not drawn anew (and its region stays the same) while the page redraws.
    h('footer', { class: 'foot two', 'data-key': 'cfoot', 'data-deep': true },
      h('div', { class: 'snackbox', role: 'status', 'data-key': 'snackbox', 'data-deep': true }, b ? h('div', { class: 'snack', 'data-key': `snack-${b.seq}`, 'data-deep': true }, mark('check', 20),
        h('span', null, `${b.keys.length} sent to Delete with no YouTube copy, ${gb(b.size)}. Nothing is deleted yet.`),
        button('undosend', 'txt', 'Undo', undoSend), step === 1 ? button('godelete', 'txt', 'Go to Delete', goDelete) : null)
        : g ? h('div', { class: 'snack', 'data-f': 'groupbar', 'data-key': `snack-g${g.seq}`, 'data-deep': true }, mark('check', 20), h('span', null, g.text), button('undogroup', 'txt', 'Undo', undoGroup)) : null),
      h('span', { class: 'pg' }, turn('prev', 'Previous page', 'left', page === 0, () => { page = Math.max(0, page - 1); render(); }), h('span', null, where),
        turn('next', last ? 'Read more videos' : 'Next page', 'right', last && (!more || reading || !!run), () => { if (page + 1 < Math.ceil(gridList().length / perPage())) { page += 1; render(); } else goTo(page + 1, 1); })), note(hints),
      why ? h('span', { class: 'why', id: 'why' }, why) : null,
      button('senddel', 'btn sec', bare.length ? `Send ${bare.length} to Delete, no copy` : 'Send to Delete, no copy', sendPicked, { disabled: !!offSend, 'aria-describedby': offSend ? 'why' : null }),
      noPhotos ? button('photos2', 'btn', 'Open Google Photos', openPhotos)
        : button('copy', 'btn', ticked.length ? `Move ${ticked.length} to YouTube, ${gb(sum(ticked))}` : 'Move to YouTube', () => askMove(), { disabled: !!offMove, 'aria-describedby': offMove ? 'why' : null })),
  ];
}
function tile(x) {
  const { v, st } = x;
  const can = canCopy(st.s);
  const on = can && sel.has(v.key);
  const when = Number.isFinite(v.timestamp) ? day(v.timestamp) : '';
  const id = `t-${v.key}`;
  const name = v.fileName ?? 'the video';
  return h('li', { 'data-key': v.key, 'data-deep': true }, h('div', { class: `vid${on ? ' on' : ''}${can ? '' : ' off'}`, title: can ? null : st.meta },
    can ? h('input', { id, class: 'cb', type: 'checkbox', checked: on, 'data-f': `tick-${v.key}`, 'aria-label': `Tick ${name}, ${when}, ${gb(v.size)}`, onclick: (e) => tickClick(e, v.key) }) : null,
    h('button', { type: 'button', class: 'pic', 'data-f': `watch-${v.key}`, 'aria-label': `Watch ${name}, ${when}`, onclick: () => watch(v.key) }, thumbOf(v.key), v.duration > 0 ? h('span', { class: 'len' }, length(v.duration)) : null),
    h('label', { class: 'cap', for: can ? id : null }, can ? [h('b', null, gb(v.size)), ` ${when}`] : h('b', { class: 'bad' }, 'Cannot be moved'))));
}
/** A video already in Move to YouTube or in Delete: faded, no tick; a click opens it there. */
function awayTile(x) {
  const { v } = x;
  const where = awayOf(x);
  const when = Number.isFinite(v.timestamp) ? day(v.timestamp) : '';
  return h('li', { 'data-key': v.key, 'data-deep': true }, h('div', { class: `vid away${where === 'Needs a look' ? ' look' : ''}` },
    h('button', { type: 'button', class: 'pic', 'data-f': `watch-${v.key}`, 'aria-label': `${v.fileName ?? 'The video'}, ${when}. ${where}. Open it there`, onclick: () => openAway(v.key) }, thumbOf(v.key), v.duration > 0 ? h('span', { class: 'len' }, length(v.duration)) : null),
    h('span', { class: 'cap' }, h('b', null, gb(v.size)), ` ${where}`)));
}
function watch(key) {
  dropStamp();
  closePlayer();
  if (key && !watching) cameFrom = { page, y: scrollY };
  watching = key;
  said = null;
  if (key) sentBar = backBar = groupBar = null;
  if (key) playClip(key, false); else render();
  toMain();
  // Near the end of what was read: read on, so the arrows do not run out.
  const list = pile();
  if (key && step === 1 && nextToken !== null && started && photosOpen && !busy && list.findIndex((x) => x.v.key === key) >= list.length - 3) setTimeout(() => { if (!busy && watching) goTo(page, 1); });
}
function turnTo(by) {
  if (step !== 1) return;
  if (stamp) return endStamp(); // the arrows only end the moment
  if (Date.now() < calmUntil) return;
  const list = pile();
  const at = list.findIndex((x) => x.v.key === watching);
  const next = at < 0 ? null : list[at + by];
  if (next) watch(next.v.key);
}
/** Back to the same page and place, or to the page of the video reached with the arrows. */
function leaveWatch() {
  dropStamp();
  const key = watching ?? pairing;
  const one = step === 1;
  if (one) page = Math.max(0, Math.floor(gridList().findIndex((x) => x.v.key === key) / perPage()));
  const same = !one || page === cameFrom?.page;
  pairing = null;
  watch(null);
  queueMicrotask(() => { scrollTo(0, same ? cameFrom?.y ?? 0 : 0); document.querySelector(`[data-f="watch-${key}"]`)?.focus({ preventScroll: same }); });
}
const MOMENT = 1000; // how long the layer shows after an answer, before the next video
/** An answer only marks or ticks: nothing is sent and Google Photos is not touched. */
function answer(kind, e) {
  if (e.detail > 1) return; // a double click would answer for the next video too
  if (stamp) return endStamp(); // a press during the moment only ends it
  if (Date.now() < calmUntil) return; // the next video has only just come
  const key = watching;
  const list = pile();
  const at = list.findIndex((x) => x.v.key === key);
  if (at < 0) return;
  const x = list[at];
  const was = { key, tick: sel.has(key) };
  const back = kind === 'copy' && was.tick; // given twice, it is taken back
  decide(key, back ? null : kind);
  // The next one, never one before it: a ticked one stays, one sent to Delete at the end closes the player.
  const next = back ? key : list[at + 1]?.v.key ?? (kind === 'copy' ? key : null);
  const last = !back && at === list.length - 1;
  const facts = [gb(x.v.size), Number.isFinite(x.v.timestamp) ? day(x.v.timestamp) : ''].filter(Boolean).join(', ');
  const text = back ? 'Not ticked any more.' : kind === 'copy' ? `Ticked to move: ${facts}. It moves when you press Move ${picked().move.length} to YouTube.`
    : `Sent to Delete with no YouTube copy: ${facts}. Nothing is deleted until you say yes there.`;
  said = { text: last ? `${text} That was the last one.` : text, was, mini: back ? null : key };
  seq += 1;
  plus = kind === 'bare' ? { n: 1, seq } : null;
  if (next !== key) {
    // For a second the video stays, under a layer that says what happened; then the next one, or the grid.
    stamp = { key, x, list, kind, next, timer: setTimeout(endStamp, MOMENT) };
    if (next === null) say(said.text); // the player closes, so it is said where it stays on the page
  }
  render();
}
/** The moment is over (or skipped): on to the next video, keeping the note with its Undo. */
function endStamp() {
  if (!stamp) return;
  const { next, list, key, kind, x } = stamp;
  dropStamp();
  if (step !== 1 || watching !== key) return render(); // the page moved on meanwhile
  calmUntil = Date.now() + CALM;
  const now = pile();
  const keep = said;
  const f = document.activeElement?.dataset?.f; // where the keyboard is: the answer just given, unless the user moved on
  const to = next === null ? null : now.find((x) => x.v.key === next) ?? now[Math.min(Math.max(0, list.findIndex((x) => x.v.key === key)), now.length - 1)];
  if (to) { watch(to.v.key); said = keep; render(); if (f) focusOn(f); return; }
  // Nothing after it: back to the grid, with the same bar as the grid's own Send, so Undo and Go to Delete stay.
  if (kind === 'bare' && keep?.was) { seq += 1; sentBar = { keys: [key], size: x.v.size ?? 0, seq, ticks: new Set(keep.was.tick ? [key] : []) }; }
  leaveWatch();
  if (sentBar) focusOn('undosend');
}
function dropStamp() {
  if (!stamp) return;
  clearTimeout(stamp.timer);
  stamp = null;
}
function undoAnswer() {
  dropStamp();
  const { key, tick } = said.was;
  decide(key, tick ? 'copy' : null);
  plus = null;
  if (key !== watching && pile().some((x) => x.v.key === key)) watch(key);
  said = { text: 'Undone.' };
  render();
}
/** The two answers in step 3, for a video with no YouTube copy: delete it now (after the usual yes), or move it first. */
function answer3(kind, e) {
  if (e?.detail > 1) return;
  const key = watching;
  if (kind === 'bare') {
    // The one-video yes question, as from the list; the player stays if the user says no.
    const k = pick = key;
    trashIt().then(() => { if (pick !== k) picks.delete(k); render(); });
    return;
  }
  decide(key, 'copy');
  listNote = 'It is in step 1 again, ticked to move.';
  say(listNote);
  leaveWatch();
}
function togglePlay() {
  const v = clip?.box?.querySelector('video');
  if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); }
}
const shut = () => h('button', { type: 'button', class: 'ib shut', 'data-f': 'back', 'aria-label': 'Back', title: 'Back', onclick: leaveWatch }, mark('fail', 24));
const BEFORE = 'Nothing happens yet. You say yes before anything is moved or deleted.';
function watchView(x, list) {
  const { v, st } = x;
  const three = step === 3;
  const at = list ? list.indexOf(x) : 0;
  const can = canCopy(st.s);
  const on = !three && can && sel.has(v.key);
  const held = stamp?.key === v.key ? stamp : null; // the moment right after an answer
  const nav = (f, label, sign, by, off) => h('button', { type: 'button', class: 'ib', 'data-f': f, 'aria-label': label, title: label, disabled: off, onclick: () => turnTo(by) }, mark(sign, 28));
  const facts = [v.size ? gb(v.size) : '', Number.isFinite(v.timestamp) ? day(v.timestamp) : '', v.duration > 0 ? length(v.duration) : ''].filter(Boolean).join(', ');
  const noCopy = can ? '' : st.s !== 'no' ? 'It cannot be moved now.' : v.original === false ? 'Google Photos does not hold the original, so it cannot be moved.' : `${st.meta.replace(/\.$/, '')}, so it cannot be moved.`;
  const W = three ? PLAYER.del : PLAYER.choose;
  const not3 = three ? (lock() ? 'Look in the trash first.' : otherwork()) : ''; // why Delete is grey here
  const line = said ? [said.mini ? h('span', { class: 'mini', 'aria-hidden': 'true' }, thumbOf(said.mini)) : null, h('span', null, said.text, said.was ? [' ', button('undo', 'txt', 'Undo', undoAnswer)] : null)]
    : h('span', null, three ? not3 || [noCopy, W.note].filter(Boolean).join(' ') : noCopy || (on ? 'Ticked to move. Press again to untick.' : BEFORE));
  const reply = (kind, f, cls, text, off, pressed) => h('button', { type: 'button', class: cls, 'data-f': f, 'aria-pressed': pressed, 'aria-describedby': 'why', disabled: off, onclick: (e) => (step === 3 ? answer3(kind, e) : answer(kind, e)) }, text);
  const screen = photosSide(v, false, null);
  // A press on the layer, or any key, ends the moment early. The note below says the same in words.
  if (held) screen.append(h('div', { class: 'stamp', 'data-key': `stamp-${v.key}`, 'aria-hidden': 'true', onclick: endStamp }, h('span', { class: 'sk' }, mark('check', 30)), h('strong', null, held.kind === 'bare' ? 'Sent to Delete, no YouTube copy' : 'Ticked to move'), h('span', null, held.next === null ? 'That was the last one.' : 'Next video in a moment')));
  return [
    main('watch', 'watch', h('div', { class: 'ttl' }, h('h1', null, W.title), h('span', { class: 'mute', title: v.fileName ?? null }, three ? `${facts}. ${W.facts}` : `${facts}. Video ${at + 1} of ${list.length}`), shut()),
      h('div', { class: 'film', 'data-key': 'film', 'data-deep': true }, nav('wprev', 'Previous video', 'left', -1, three || at === 0), screen, nav('wnext', 'Next video', 'right', 1, three || at >= list.length - 1))),
    // Keyed, so the note stays one live region while the videos change.
    h('footer', { class: 'foot ask3', 'data-key': 'wfoot', 'data-deep': true }, h('span', { class: 'mute sm side1', id: 'why', role: held?.next === null ? null : 'status', 'data-key': 'side1', 'data-deep': true }, line), // said once
      three ? button('wback', 'txt', BACK.one, (e) => { if (e.detail > 1) return; const k = watching; backToChoose([k]); leaveWatch(); focusOn('undobare'); }) : null,
      reply('bare', 'wbare', three ? 'btn bare' : 'btn sec', W.bare, !!not3), reply('copy', 'wtick', 'btn', W.copy, !can, three ? null : String(on))),
  ];
}

// ---- step 2
/** Ticked and started, and waiting for "Continue". */
const waiting = (all) => (run ? [] : moveRows(all).filter((x) => x.p === 'moving' && sel.has(x.v.key) && canCopy(x.st.s)));
/**
 * Uploaded, and YouTube is still at it: in step 2, with a live line and a bar on its picture.
 * Not asked yet counts only for what was uploaded in this visit: before YouTube's first answer
 * every moved video looks the same, also ones finished long ago.
 */
const withYouTube = (x) => x.p === 'working' && (x.st.s === 'proc' || x.st.s === 'sent' && !(askFailed && !asking) && cameNew.has(x.v.key));
/** How far YouTube is with it: { pct, leftMs } as YouTube said (never lower than before), or null. */
const ytAt = (x) => (x.v.record?.id && best.get(x.v.record.id)) || null;
/** Looked for on the channel in this visit, and not found there (E37, E38). */
const lostOnYT = (x) => x.st.s === 'again' && notFound.has(x.v.key);
/** Why it stays in Google Photos: its upload broke off and it was never checked from start to end, or it is on another channel. A shared album is no reason (v58). */
const isBroke = (x) => x.p === 'stays' && /start to end/.test(x.st.ax ?? '');
const isChannel = (x) => x.p === 'stays' && x.st.s !== 'again' && /another channel/i.test(x.st.word ?? '');
/** Why these stay, counted for stayWords (v55a). "Moved before" ones are not on YouTube as far as known, so not counted. */
const whyStay = (rows) => {
  const on = rows.filter((x) => x.p === 'stays' && x.st.s !== 'again');
  const [broke, channel] = [on.filter(isBroke).length, on.filter(isChannel).length];
  return { broke, channel, other: on.length - broke - channel };
};
/** In a shared album, as Google Photos last said (v58). Unknown is not shown as shared; the gates refuse it anyway. */
const inShared = (key) => details.get(key)?.sharedAlbums?.length > 0;
/** The one state under a picture. */
function caption(x) {
  const { st, p, v } = x;
  const out = (kind, text, tone, part, more = {}) => ({ kind, text, tone, part, ...more });
  const live = run?.get(v.key);
  const part = live?.part;
  const n = Math.floor((part ?? 0) * 100);
  if (finding?.keys.includes(v.key)) {
    if (finding.found.has(v.key)) return out('check', 'Found', 'c-safe');
    if (finding.missing.has(v.key)) return out('ask', 'Not found on YouTube', 'c-wait');
    return finding.keys.indexOf(v.key) === finding.at ? out('clock', 'Looking on YouTube', 'c-yt') : out('clock', 'Waiting to look', 'mute');
  }
  if (lostOnYT(x)) return out('ask', 'Not found on YouTube', 'c-wait');
  if (p === 'look') return out('ask', 'Please look', 'c-wait');
  // Two at a time (v56, E56): while the others are still being moved, they carry on.
  if (p === 'lost') return out('fail', 'It did not arrive', 'c-stop', undefined, run && failed.has(v.key) && runKeys.includes(v.key) ? { sub: LANES.others, wrap: true } : {});
  if (p === 'moving') {
    // Being sent now (E55), at most two: each with its own bar and its own time left.
    if (live && live.text !== 'waiting') {
      if (st.s === 'pause') return out('up', `Paused at ${n}%`, 'c-wait', n);
      const sub = live.placed && Date.now() - live.placed < PLACED_MS ? LANES.placed : videoLeft({ size: v.size, part, first: live.first });
      return out('up', `Uploading ${n}%`, 'c-go', n, sub ? { sub } : {});
    }
    // After Stop (E57): what YouTube holds part of goes on in its own session.
    if (!live && st.s === 'cut') return out('up', STOPPED.tile, 'mute', undefined, { sub: STOPPED.tileSub, wrap: true });
    return out('up', 'Waiting', 'mute');
  }
  if (st.s === 'again') return out('info', 'Moved before', 'mute');
  if (p === 'stays') {
    // v55, v55a: the same words as the Choose grid (v52), with the reason under them.
    if (isChannel(x)) return out('info', STAYS.text, 'mute', undefined, { sub: STAYS.channel, wrap: true });
    return out('info', STAYS.text, 'mute', undefined, { sub: isBroke(x) ? STAYS.broke : STAYS.also, wrap: true });
  }
  if (withYouTube(x)) {
    // A known % fills the bar; without one, the bar is striped and the line counts up from the upload.
    const at = ytAt(x);
    return at ? out('clock', 'YouTube is working', 'c-yt', at.pct, { sub: progressWords(at) })
      : out('clock', 'YouTube is working', 'c-yt', 100, { sub: agoWords(v.record?.at), striped: true });
  }
  if (st.s === 'sent') return askFailed && !asking ? out('info', 'Not known now', 'mute') : out('clock', 'YouTube is working', 'c-yt');
  return details.has(v.key) && !details.get(v.key) && !loading ? out('info', 'Not known now', 'mute') : out('clock', 'Comparing…', 'mute');
}
/**
 * The next step: Delete, or choosing more. The main button never counts videos from earlier moves (v55):
 * what this move sent to Delete, or "Go to Delete" with no number. When nothing from this move is there,
 * the way to step 3 is the quiet "Go to Delete: N from before". `text` is the footer's note.
 */
function nextFoot(all, text, { sec = false, stays = false } = {}) {
  const mv = thisMove();
  const w = nextWords({ mine: onYouTube(all).filter((x) => mv.has(x.v.key)).length, total: delCount(all), stays });
  const left = [note([text, w.note].filter(Boolean).join(' ')), w.quiet ? button('tobefore', 'txt', w.quiet, () => go(3)) : null];
  return w.main === 'delete' ? foot(left, 'todelete', w.text, () => go(3)) : foot(left, 'tochoose', w.text, () => go(1), { sec });
}
/** "Checked 20 seconds ago. Check now": from the last real answer, and redrawn each second while shown. */
function liveLine() {
  const text = asking && !askedAt ? 'Asking YouTube…' : checkedWords(askedAt ? Date.now() - askedAt : NaN);
  return h('span', { class: 'live sm', 'data-key': 'live', 'data-deep': true }, h('i', { 'aria-hidden': 'true' }), h('span', null, text),
    h('button', { type: 'button', class: 'lnkb', 'data-f': 'checknow', 'aria-disabled': asking ? 'true' : null, onclick: checkNow }, asking ? 'Checking…' : 'Check now'));
}
/** Asks YouTube at once. One question at a time: while one is out, or within 5 seconds of the last one, this does nothing. */
const CHECK_GAP = 5000;
function checkNow() {
  if (asking || Date.now() - askStarted < CHECK_GAP || (busy && busy.kind !== 'list') || dialog) return;
  askAgain();
}
/** Step 2, with the bar after "Put them back in Choose" above its footer (not in the view of both copies). */
function moveView(all) {
  const out = moveBody(all);
  const f = pairing ? null : [out].flat(9).find((e) => e?.tagName === 'FOOTER');
  f?.prepend(h('div', { class: 'snackbox', role: 'status', 'data-key': 'psnackbox', 'data-deep': true }, putBar ? h('div', { class: 'snack', 'data-key': `psnack-${putBar.seq}`, 'data-deep': true }, mark('check', 20),
    h('span', null, STOPPED.bar(putBar.keys.length)), button('undoback', 'txt', 'Undo', undoBack)) : null));
  return out;
}
/**
 * "Put them back in Choose" (canvas v53): every video that waits to continue goes back to Choose, unticked.
 * The half-sent upload is dropped only when YouTube says it holds part of it; then a later Move starts over.
 * One YouTube holds whole is kept (as uploaded). One YouTube cannot say about is left as it is: it still waits.
 */
const putBack = () => work('putback', 'Putting them back in Choose', (signal) => exclusive(async () => {
  const keys = []; const was = new Map();
  for (const x of waiting(everything())) {
    const key = x.v.key;
    const r = await getRecord(key);
    if (r) {
      let probe = null;
      if (r.state === 'sending' && r.channel === channel?.id) {
        try { probe = await probeSession({ sessionUri: r.sessionUri, size: r.size, token: await yt.getToken(CLIENT_ID, false), signal }); } catch (e) {
          signal.throwIfAborted();
          log(`${x.v.fileName}: YouTube did not answer about the half-sent upload (${e?.message ?? e}).`);
        }
      }
      const plan = putBackPlan(r, probe, channel?.id, new Date().toISOString());
      if (plan.do === 'keep') {
        await setRecord(key, plan.record);
        sel.delete(key); queued.delete(key);
        log(`${x.v.fileName}: YouTube has all of it, so it stays in Move to YouTube.`);
        continue;
      }
      if (plan.do === 'leave') { log(`${x.v.fileName}: it is not known what YouTube holds, so it still waits to continue.`); continue; }
      was.set(key, r);
      await removeRecord(key);
      log(`${x.v.fileName}: the half-sent upload is dropped (YouTube held ${probe.offset} of ${r.size} bytes). A later Move starts over.`);
    }
    sel.delete(key); queued.delete(key);
    keys.push(key);
  }
  records = await allRecords();
  if (keys.length) {
    seq += 1;
    putBar = { keys, was, seq };
    log(`${count(keys.length)} put back in Choose.`);
    say(STOPPED.bar(keys.length));
  }
})).then(() => focusOn(putBar ? 'undoback' : 'continue'));
/** Undo on that bar: the same videos wait to continue again, the half-sent one with its upload as it was. */
const undoBack = () => work('putback', 'Undo: they wait again', () => exclusive(async () => {
  const b = putBar;
  putBar = null;
  if (!b) return;
  for (const key of b.keys) {
    if (await getRecord(key)) { log(`${videoName(key)}: changed since, so it stays in Choose.`); continue; } // never over a newer record
    const r = b.was.get(key);
    if (r) await setRecord(key, r);
    sel.add(key); queued.add(key);
  }
  records = await allRecords();
  say(`${count(b.keys.length)} ${b.keys.length === 1 ? 'waits' : 'wait'} to continue again.`);
})).then(() => focusOn('continue'));
function moveBody(all) {
  const list = moveRows(all);
  const seen = pairing && all.find((x) => x.v.key === pairing && x.p !== 'choose');
  if (seen) return pairView(seen);
  if (notice && !run && !lastRun?.halted) return noticeView();
  if (finding && !run) return findView(all);
  if (!list.length) return calm('quiet', 'check', 'c-safe', 'Nothing needs you here.', 'What you move shows its progress here. What passes every check goes to Delete by itself.', nextFoot(all, goneNote));
  const of = (p) => list.filter((x) => x.p === p);
  const withYT = list.filter(withYouTube);
  const work_ = withYT.length;
  const lost = of('lost').length;
  const wait = waiting(all);
  const go_ = 'They move on to Delete by themselves.';
  const later = [goneNote, work_ ? 'You can close this page and come back later.' : ''].filter(Boolean).join(' ');
  let v;
  if (run) {
    const p = pct();
    // Two at a time (v56, E55, E56): no "Video 3 of 6" any more; one bar for the whole batch.
    const sub = movingSub({ left: run.size, up: progress.up ?? 0, total: progress.count, fails: progress.fails ?? 0, time: timeLeft(progress) });
    v = want ? { head: want.problem ? `Still paused. ${want.problem.title}` : 'Paused. Please sign in again.', sub: 'Nothing is lost.', n: p, isHeld: true, small: sentLine(progress), foot: foot(note(`Use the same channel: ${channel.title}.`), 'resume', 'Sign in to YouTube', resumeSignIn) }
      : { head: `Moving ${count(progress.count)} to YouTube`, sub, n: p, small: sentLine(progress), foot: foot(note('Keep this tab and the Google Photos tab open.'), 'stop', 'Stop', () => busy?.abort(), { sec: true }) };
  } else if (wait.length) { // also after a later Move of other videos: what waits is never left without Continue
    const r = lastRun ?? {};
    const why = (r.halted && notice) || null;
    // Canvas v53 (XE-stopped): the heading counts only what waits; "2 of 6" is what was moved together.
    const t = stopTally(stopBatch?.keys ?? wait.map((x) => x.v.key), (k) => {
      const rec = records.get(k);
      return { size: videos.get(k)?.size ?? rec?.size, up: rec?.state === 'uploaded', half: rec?.state === 'sending' };
    }, stopBatch?.parts);
    const w = stoppedWords({ waiting: wait.length, up: t.up, total: t.total });
    const off = busy && busy.kind !== 'list' ? 'Wait a moment.' : '';
    // A quiet way out, with no question: Undo is on the bar after it.
    const left = [note(halfNote(wait.filter((x) => x.st.s === 'cut').length)), button('putback', 'txt', STOPPED.back, putBack, { disabled: !!off })];
    const cont = why?.action === 'photos' && photosOpen === false ? foot(left, 'photos3', 'Open Google Photos', openPhotos)
      : foot(left, 'continue', `Continue with ${wait.length}`, () => startMove(waiting(everything()).map((x) => x.v.key)), { off: why?.kind === 'clock' ? 'Try again tomorrow.' : off });
    v = { head: why ? why.title : w.head, sub: why ? why.text : w.sub, n: t.pct, isHeld: true, small: w.small, foot: cont };
  } else if (askFailed && !asking) {
    v = { head: 'Nothing is confirmed right now.', sub: 'YouTube did not answer.', foot: foot(note('Nothing moves on until it answers.'), 'askagain', 'Try again', askAgain, { off: busy && busy.kind !== 'list' ? 'Wait a moment.' : '' }) };
  } else {
    const ended = lastRun && !lastRun.stopped && !lastRun.halted;
    const look = of('look').length;
    const open = of('working').length;
    const nf = list.filter(lostOnYT).length; // looked for on the channel in this visit, not found (E37)
    // v55 (E50, E51): what of this move stays in Google Photos, and why; and what of it went on to Delete.
    const mv = thisMove();
    const sw = stayWords({ went: onYouTube(all).filter((x) => mv.has(x.v.key)).length, ...whyStay(all.filter((x) => mv.has(x.v.key))) });
    // v55a (4b): never "Nothing needs you here" while step 2 shows only videos that stay, whatever the visit.
    const sw2 = !sw && list.every((x) => x.p === 'stays' && x.st.s !== 'again') ? stayWords(whyStay(list)) : null;
    v = nf ? { head: `${foundHere} found on YouTube. ${nf} ${nf === 1 ? 'was' : 'were'} not found.`, sub: 'The found ones are back where they were.' }
      : lost && ended ? { head: `Uploading is finished. ${lost} did not arrive.`, sub: work_ ? go_.replace('They', 'The others') : '' }
      : work_ ? { head: `YouTube is working on ${count(work_)}.`, sub: work_ === 1 ? 'It moves on to Delete by itself.' : go_ }
        : open ? { head: asking ? 'Asking YouTube…' : 'Comparing the copies…', sub: '' }
          : look + lost ? { head: `${count(look + lost)} ${look + lost === 1 ? 'needs' : 'need'} you.`, sub: '' }
            : sw ? { head: sw.head, sub: sw.sub, note: sw.note, stays: true }
              : sw2 ? { head: sw2.head, sub: sw2.sub, note: sw2.note }
                : { head: 'Nothing needs you here.', sub: wait.length ? '' : `${count(list.length)} ${list.length === 1 ? 'stays' : 'stay'} in Google Photos.` };
    v.foot = photosOpen === false && open ? foot(note(later), 'photos3', 'Open Google Photos', openPhotos, { warn: 'No Google Photos tab is open.' })
      : nextFoot(all, v.note !== undefined ? [later, v.note].filter(Boolean).join(' ') : nf ? [goneNote, 'You can close this page and come back later.'].filter(Boolean).join(' ') : later, { sec: !!work_ && !nf, stays: !!v.stays });
    if (work_) {
      v.live = liveLine();
      if (withYT.some((x) => isSlow(x.v.record?.at))) v.slow = SLOW_NOTE;
    }
  }
  liveShown = !!v.live;
  loadThumbs(list.slice(0, 40)).catch(() => {});
  return [
    main('move', 's2', h('div', { class: 'stack g16', 'data-key': 'top', 'data-deep': true },
      // Keyed, so the line that counts each second is redrawn alone and the dot keeps its pulse.
      h('div', { class: 'ttl', 'data-key': 'ttl', 'data-deep': true }, h('h1', null, v.head), v.sub ? h('span', { class: 'mute' }, v.sub) : null, v.live ?? null,
        v.slow ? h('p', { class: 'vwarn slowp', 'data-key': 'slow' }, mark('info', 20), h('span', null, v.slow)) : null),
      v.n === undefined ? null : h('div', { class: 'line g16 barline' }, h('span', { class: 'pc' }, `${v.n}%`),
        h('div', { class: `prog${v.isHeld ? ' held' : ''}`, role: 'progressbar', 'aria-label': v.barLabel ?? 'Uploaded', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(v.n) }, h('span', { style: `width:${v.n}%` })),
        v.small ? h('span', { class: 'mute sm' }, v.small) : null)),
    h('ul', { class: 'grid five5', 'data-key': 'mgrid', 'data-deep': true }, list.map(moveTile))),
    v.foot,
  ];
}
/** E36: finding them on the channel again, after a new sign-in or the 30-day check. Only the ones looked for. */
function findView(all) {
  const f = finding;
  const list = f.keys.map((k) => all.find((x) => x.v.key === k)).filter(Boolean);
  const n = Math.round((f.at / Math.max(1, f.keys.length)) * 100);
  const again = f.why === 'refresh'
    ? { head: 'Checking your moved videos on YouTube again', sub: 'Every 30 days each one is found on your channel again before it can be deleted.' }
    : { head: 'Finding your moved videos on YouTube', sub: 'You signed in again, so each one is found on your channel before it can be deleted.' };
  loadThumbs(list.slice(0, 40)).catch(() => {});
  return [
    main('move', 's2', h('div', { class: 'stack g16', 'data-key': 'top', 'data-deep': true },
      h('div', { class: 'ttl', 'data-key': 'ttl', 'data-deep': true }, h('h1', null, again.head), h('span', { class: 'mute' }, again.sub)),
      h('div', { class: 'line g16 barline' }, h('span', { class: 'pc' }, `${n}%`),
        h('div', { class: 'prog', role: 'progressbar', 'aria-label': 'Looked for', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(n) }, h('span', { style: `width:${n}%` })),
        h('span', { class: 'mute sm' }, `${f.at} of ${f.keys.length} looked for`))),
    h('ul', { class: 'grid five5', 'data-key': 'fgrid', 'data-deep': true }, list.map(moveTile))),
    nextFoot(all, 'Nothing is uploaded or deleted while it looks.', { sec: true }),
  ];
}
function moveTile(x) {
  const { v } = x;
  const c = caption(x);
  // Keyed down to the picture, so a striped bar keeps moving while the line under it counts.
  return h('li', { 'data-key': v.key, 'data-deep': true }, h('div', { class: 'vid', 'data-key': 'vid', 'data-deep': true },
    h('button', { type: 'button', class: 'pic', 'data-f': `watch-${v.key}`, 'aria-label': `${c.text}.${c.wrap ? ` ${c.sub}` : ''} Look at both copies of ${v.fileName ?? 'the video'}`, onclick: () => pair(v.key) }, thumbOf(v.key),
      c.part === undefined ? null : h('span', { class: `pb${c.striped ? ' ind' : ''}`, 'aria-hidden': 'true' }, h('i', { style: `width:${c.part}%` }))),
    h('span', { class: 'cap' }, h('b', { class: c.tone }, mark(c.kind, 16), c.text), c.sub ? h('span', { class: c.wrap ? 'tsub wrap' : 'tsub' }, c.sub) : null)));
}

// ---- both copies of one video, whenever the user wants
function pair(key) {
  closePlayer();
  putBar = sentBar = backBar = null;
  cameFrom = { page, y: scrollY };
  pairing = key;
  scrollTo(0, 0);
  render();
  loadFacts();
  toMain();
}
function pairView(x) {
  const { v, st, p } = x;
  const video = statuses.get(v.record?.id);
  const f = verdict(x);
  const lost = lostOnYT(x); // E38: not found on the channel
  const facts = lost ? factsOf(x).map((t) => ({ ...t, b: '—', m: 'notfound' })) : factsOf(x);
  const len = isoLength(video?.contentDetails?.duration);
  const idle = !busy || busy.kind === 'list';
  const none = lost ? 'It may have been deleted on YouTube.' : st.s === 'again' ? 'Not found on YouTube yet.' : st.s === 'ask' ? 'Nobody knows yet whether it is there.' : st.s === 'fail' && !v.record || st.s === 'stop' && !video ? 'It is not on YouTube.' : ['up', 'wait', 'pause', 'lib', 'cut', 'fail'].includes(st.s) ? 'It is not there yet.'
    : st.s === 'sent' ? 'YouTube has not answered about it.' : st.s === 'proc' ? 'YouTube is still working on it.' : !ytReady(video) ? 'YouTube has nothing to play.' : '';
  const vis = visOf(v);
  const drift = vis?.way === 'less'; // made less private outside this app
  const can = p === 'youtube' && step === 3 && !drift;
  const not = can ? lock() ? 'Look in the trash first.' : otherwork() : '';
  const studio = v.record?.id ? `https://studio.youtube.com/video/${v.record.id}/edit` : 'https://studio.youtube.com/';
  const kept = can && vis?.way === 'more' ? `YouTube kept it ${visName(vis.actual)}, not ${visName(vis.chosen)}. That is safer, so it can still be deleted. ` : '';
  const side = lost ? `It stays in Google Photos and cannot be deleted here. Changed its description on YouTube? Put back the line “${originalLine(v.fileName)}”, then look again.` : drift ? `Set it back to ${visName(vis.chosen)} in YouTube Studio, then check again.` : not || (can ? `${kept}The YouTube copy stays.` : '');
  return [
    main('pair', 'watch', h('div', { class: 'ttl' }, h('span', { class: f.tone, style: 'align-self:center' }, mark(f.kind, 30)), h('h1', null, f.title), h('span', { class: 'mute', title: v.fileName ?? null }, f.why), shut()),
      h('section', { class: 'cmp p2', 'aria-label': 'The two copies', 'data-key': `cmp-${v.key}`, 'data-deep': true },
        h('div', { class: 'pair', 'data-key': 'pair', 'data-deep': true }, photosSide(v), none ? h('div', { class: 'scr nil', 'data-key': 'nil' }, h('p', null, none)) : youtubeSide(v, video, len ? length(len) : '')),
        h('table', null, h('thead', null, h('tr', null, h('th', { class: 'rh' }, h('span', { class: 'vh' }, 'Copy')), facts.map((t) => h('th', { scope: 'col' }, t.name)))),
          h('tbody', null, h('tr', null, h('th', { class: 'rh', scope: 'row' }, 'Google Photos'), facts.map((t) => h('td', null, t.a))), h('tr', null, h('th', { class: 'rh', scope: 'row' }, 'YouTube'), facts.map((t) => h('td', null, t.b))),
            h('tr', null, h('th', { class: 'rh', scope: 'row' }, 'Same?'), facts.map((t) => { const w = t.name === 'Seen by' && t.m === 'diff' ? ['stop', 'Not as you chose', 'c-stop'] : word(t.m); return h('td', { class: 'm' }, h('span', { class: w[2] }, mark(w[0], 16), w[1])); })))))),
    h('footer', { class: 'foot ask3' }, h('span', { class: 'mute sm side1' }, side), button('pback', 'btn sec', 'Back', leaveWatch),
      drift ? link('btn', 'Open YouTube Studio', studio, { 'data-f': 'studio' }) : null,
      can ? button('pdel', 'btn', `Delete from Google Photos, ${gb(v.size)}`, () => { const k = pick = pairing; trashIt().then(() => { if (pick !== k) picks.delete(k); }); }, { disabled: !!not }) : null,
      st.s === 'ask' ? [button('notthere', 'btn sec', 'It is not there', clearUncertain, { disabled: !idle }), drift ? null : link('btn', 'Open YouTube Studio', studio)] : null,
      lost ? [button('lookagain', 'btn sec', 'Look again', lookAgain1, { disabled: !idle }), button('moveagain', 'btn', 'Move to YouTube again', moveAgain, { disabled: !idle || !!run })] : null,
      p === 'lost' ? button('redo', 'btn', 'Try again', () => { const k = pairing; pairing = null; startMove([k]); }, { disabled: !idle }) : null),
  ];
}

// ---- step 3
const PER = 6;
const otherwork = () => (run ? 'Wait until uploading has finished.' : busy && busy.kind !== 'list' ? 'Wait a moment.' : '');
/** Step 3, with the bar above its footer (not in the player or the view of both copies). */
function deleteView(all) {
  const out = deleteBody(all);
  const f = watching || pairing ? null : [out].flat(9).find((e) => e?.tagName === 'FOOTER');
  f?.prepend(delSnack());
  return out;
}
function deleteBody(all) {
  const rows = delRows(all);
  const bare = rows.filter((x) => x.p === 'choose');
  if (busy?.kind === 'trash' && many) {
    const m = many;
    return calm('delmany', 'clock', 'mute', `Deleting ${m.index + 1} of ${m.n}…`, `Each one is read back before the next.${m.went ? ` ${m.went} ${m.went === 1 ? 'is' : 'are'} in the trash so far.` : ''}`,
      foot(note('Keep this tab and the Google Photos tab open.'), 'stopmany', 'Stop after this one', () => { m.stop = true; say('It stops after this one.'); render(); }, { off: m.stop ? 'It stops after this one.' : '' }));
  }
  if (busy?.kind === 'trash') return calm('deleting', 'clock', 'mute', 'Moving it to the trash…', 'Please wait. It is read back to be sure.', foot(null, 'deleting', 'Deleting', null, { off: 'This takes a moment.' }));
  if (busy?.kind === 'check') return calm('checking', 'clock', 'mute', many ? 'Checking the copies once more…' : 'Checking the copy once more…', 'YouTube is asked now. Nothing is deleted yet.', foot(null, 'checking', 'Deleting', null, { off: 'This takes a moment.' }));
  if (busy?.kind === 'look') return calm('looking', 'clock', 'mute', 'Reading the trash and the list again…', 'Nothing is changed.', foot(null, 'looking', 'Reading', null, { off: 'This takes a moment.' }));
  const l = lock();
  if (l) return lockView(l);
  if (trashed) {
    const t = trashed;
    const b = batch?.t === t ? batch : null; // the end of a delete of several
    // One count for everything here: the videos deleted in this visit, as the iPhone steps take them all at once.
    const here = trashedHere.map((k) => trashedInfo.get(k)).filter(Boolean);
    const ph = doneWords(here.length ? here : [t]);
    const { size } = ph;
    const warn = b ? batchLine(b) : '';
    const more = rows.length > 0;
    const mine = () => trashedHere.slice(-8).map((k) => h('span', null, thumbOf(k)));
    const tap = () => h('i', { class: 'tap' });
    const COLORS = ['#6b8fb5', '#c9a36b', '#8fb07a', '#b57a8f', '#7a9fb0', '#c4b06b', '#7f86c4', '#b08a6b', '#6bb0a4'];
    const phone = (...kids) => h('div', { class: 'fone', 'aria-hidden': 'true' }, kids);
    const stepText = (n, ...kids) => h('p', null, h('b', null, String(n)), h('span', null, kids));
    const strong = (t) => h('strong', null, t);
    const out = movedOut();
    const gain = out.total > 0 ? h('div', { class: 'gain', title: out.words }, ring(34, 18, 5, out.part),
      h('span', { class: 'stack g4' }, h('strong', null, size > 0 ? [h('span', { class: 'c-safe' }, `+${gb(size)}`), ' · '] : null, `${gb(out.total)} moved out so far`),
        h('span', { class: 'sm mute' }, [`${count(out.n)}.`, out.next ? `${gb(out.next * 1e9 - out.total)} more to ${out.next} GB.` : ''].filter(Boolean).join(' ')))) : null;
    return [main('done', 'aft', h('div', { class: 'ttl' }, h('span', { class: 'c-ink', style: 'align-self:center' }, mark('check', 30)), h('h1', null, ph.title), h('span', { class: 'mute' }, ph.facts), gain),
      h('section', { class: `ph3${warn ? ' tight' : ''}`, 'aria-labelledby': 'ph3h' }, warn ? h('div', { class: 'vwarn', role: 'status' }, mark('info', 20), h('span', null, warn)) : null, h('h2', { id: 'ph3h' }, ph.head), h('ol', null,
        h('li', null, phone(h('div', { class: 'fbar' }, h('span', { class: 'fq' }, 'Search'), h('span', { class: 'fav' }, initial(channel?.title), tap())), h('div', { class: 'fgrid' }, COLORS.map((c) => h('span', { style: `--c:${c}` })))),
          stepText(1, 'Open ', strong('Google Photos'), ' on your iPhone. Tap your picture, top right.')),
        h('li', null, phone(h('div', { class: 'fsheet' }, h('span', { class: 'frow' }, 'Backup', h('small', null, 'Backup complete')), h('span', { class: 'frow hot' }, 'Review out-of-sync changes', tap()), h('span', { class: 'frow no' }, '… items to delete from this device', h('em', null, '✕')), h('span', { class: 'frow' }, 'Google Photos settings'))),
          stepText(2, 'Tap ', strong('Review out-of-sync changes'), '. Not “items to delete from this device”.', h('small', { class: 'hint' }, 'Not there yet? Go back and pull down on your photos to refresh.'))),
        h('li', null, phone(h('div', { class: 'fhd' }, '‹ ', h('span', null, 'Review out-of-sync changes')), h('div', { class: 'fcard' }, h('span', { class: 'fttl' }, 'Deleted'), h('span', { class: 'fpics' }, mine()), h('span', { class: 'fbt' }, h('span', null, 'Delete'), h('span', { class: 'hot' }, 'Review', tap())))),
          stepText(3, 'Under ', strong('Deleted'), ', tap ', strong('Review'), '.')),
        h('li', null, phone(h('div', { class: 'fhd' }, '‹ ', h('span', null, 'Deleted'), h('span', { class: 'fpill hot' }, 'Delete all', tap())), h('span', { class: 'fsub' }, 'These items were deleted from a different device'), h('span', { class: 'fday' }, 'Yesterday'), h('span', { class: 'fpics' }, mine())),
          stepText(4, 'Only what you deleted here? Tap ', strong('Delete all'), '. Anything else there? Go back.'),
          h('div', { class: 'mine' }, h('span', { class: 'mute sm' }, 'Deleted here:'), trashedHere.slice(-8).map((k) => h('span', { class: 'pt3', title: videoName(k) }, thumbOf(k))))),
        h('li', null, phone(h('div', { class: 'fdim' }, h('div', { class: 'fhd' }, '‹ ', h('span', null, 'Deleted')), h('span', { class: 'fpics' }, mine())), h('div', { class: 'fdlg' }, h('strong', null, ph.ask), h('span', { class: 'fsub' }, ph.sub), h('span', { class: 'fyn' }, h('span', null, 'Don’t Allow'), h('span', { class: 'go hot' }, 'Delete', tap())))),
          stepText(5, 'Your iPhone asks. Tap ', strong('Delete'), '.'))),
        h('div', { class: 'ph3n mute' }, `Your iPhone keeps ${ph.it} in `, strong('Recently Deleted'), ' for 30 days. The space comes back after that.'))),
      foot(h('span', { class: 'mute sm' }, link('lnk', 'Open the trash', TRASH), ` to restore ${ph.it}, for 30 days.`), 'more3', more ? 'Next video' : 'Choose more videos', () => { trashed = null; if (delRows().length) { render(); settle(); toMain(); } else go(1); })];
  }
  if (notice) {
    const n = notice;
    const back3 = foot(null, 'backlist', 'Back to the list', () => { notice = null; render(); settle(); });
    if (n.title !== 'Nothing was deleted.') return noticeView();
    return calm('nothing', 'info', 'c-wait', n.title, n.text, n.action === 'photos' && photosOpen === false ? foot(null, 'photos5', 'Open Google Photos', openPhotos) : back3);
  }
  const seen = watching && bare.find((x) => x.v.key === watching);
  if (seen) return watchView(seen, null);
  const two = pairing && rows.find((x) => x.v.key === pairing && x.p === 'youtube');
  if (two) return pairView(two);
  if (unread().length && !run) {
    return photosOpen === false ? calm('bphotos', 'lib', 'mute', 'Open Google Photos first.', 'It opens in its own tab. Keep that tab open while you use this page.', foot(null, 'photos6', 'Open Google Photos', openPhotos))
      : calm('bread', 'clock', 'mute', 'Reading your videos…', 'Looking for the ones you chose earlier.', foot(null, 'bread', READING.button, null, { off: READING.why }));
  }
  if (!rows.length) return calm('empty', 'info', 'mute', 'Nothing to delete yet.', 'Choose videos in step 1. They come here when they are ready.', foot(note(listNote), 'choose3', 'Choose videos', () => go(1)));
  const pages = Math.ceil(rows.length / PER);
  delPage = Math.min(delPage, pages - 1);
  delSeen = Math.max(delSeen, delPage);
  const shown = rows.slice(delPage * PER, (delPage + 1) * PER);
  loadThumbs(shown).catch(() => {});
  const ticks = ticked(rows);
  const x = ticks.length === 1 ? ticks[0] : null; // one ticked: the path for one video
  const turn = (f, label, sign, by, off) => h('button', { type: 'button', class: 'ib', 'data-f': f, 'aria-label': label, disabled: off, onclick: () => { delPage = Math.max(0, delPage + by); sentBar = backBar = null; render(); } }, mark(sign, 20));
  const off = !ticks.length ? 'Tick the ones to delete.' : delSeen < pages - 1 ? 'Look at every page first.' : otherwork();
  const bareTicks = ticks.filter((y) => y.p === 'choose'); // only these can go back; ones on YouTube stay
  return [
    main('del', '', title(`${count(rows.length)} ${rows.length === 1 ? 'is' : 'are'} ready to delete.`, '', shown.length > 1 ? button('deltickall', 'txt all', GROUP.del(shown.length, shown.every((y) => picks.has(y.v.key))), delTickAll) : null),
    h('ul', { class: 'grid three3', 'data-key': 'dgrid', 'data-deep': true }, shown.map(delTile))),
    h('footer', { class: `foot${bareTicks.length ? ' two' : ''}` }, pages > 1 ? h('span', { class: 'pg' }, turn('dprev', 'Previous page', 'left', -1, delPage === 0), h('span', null, `Page ${delPage + 1} of ${pages}`), turn('dnext', 'Next page', 'right', 1, delPage >= pages - 1)) : null,
      note(listNote || `${ticks.length} ticked. Up to ${PER} at a time.`), off ? h('span', { class: 'why', id: 'why' }, off) : null,
      bareTicks.length ? button('putbackn', 'btn sec', BACK.many(bareTicks.length), (e) => { if (e.detail > 1) return; backToChoose(bareTicks.map((y) => y.v.key)); render(); focusOn('undobare'); }) : null,
      button('send', `btn${ticks.some((y) => y.p === 'choose') ? ' bare' : ''}`, x ? `Delete from Google Photos, ${gb(x.v.size)}` : ticks.length ? `Delete ${ticks.length} from Google Photos, ${gb(sum(ticks))}` : 'Delete from Google Photos', deletePicked, { disabled: !!off, 'aria-describedby': off ? 'why' : null })),
  ];
}
function delTile(x) {
  const { v, p } = x;
  const there = p === 'youtube';
  const on = picks.has(v.key);
  const name = v.fileName ?? 'the video';
  const when = Number.isFinite(v.timestamp) ? day(v.timestamp) : '';
  return h('li', { 'data-key': v.key, 'data-deep': true }, h('div', { class: 'vid' },
    h('input', { class: 'cb', type: 'checkbox', checked: on, 'data-f': `del-${v.key}`, 'aria-label': `Delete ${name}, ${when}, ${gb(v.size)}, ${there ? 'on YouTube' : 'no YouTube copy'}`, onclick: (e) => delClick(e, v.key) }),
    h('button', { type: 'button', class: 'pic', 'data-f': `watch-${v.key}`, 'aria-label': there ? `Look at both copies of ${name}, ${when}` : `Watch ${name}, ${when}`, onclick: () => (there ? pair(v.key) : watch(v.key)) }, thumbOf(v.key), v.duration > 0 ? h('span', { class: 'len' }, length(v.duration)) : null),
    h('span', { class: 'cap' }, h('b', null, gb(v.size)), there ? h('span', { class: 'line1 c-safe' }, mark('check', 16), 'On YouTube') : h('span', { class: 'line1 c-stop' }, mark('stop', 16), 'No YouTube copy'), there && inShared(v.key) ? h('span', { class: 'tsub wrap shd' }, mark('held', 14), SHARED_DEL.tile) : null)));
}
/** A plain click on a tick in the list. Up to PER in all. With Cmd, Ctrl or Shift, modClick takes it first (v57, board E61). */
function delClick(e, key) {
  if (!e.target.checked) picks.delete(key); else if (ticked().length < PER) picks.add(key); else e.target.checked = false;
  delPin = { key, page: delPage };
  sentBar = backBar = null;
  render();
}
/** The list's page in view as it is now, in screen order. Every one there can be ticked. */
const delShown = () => delRows().slice(delPage * PER, (delPage + 1) * PER).map((x) => ({ key: x.v.key, can: true, size: x.v.size ?? 0 }));
/** Shift-click in the list: false when there is no range, and it is a single click. */
function delRange(key) {
  const from = delPin?.page === delPage ? delPin.key : null;
  const keys = rangeKeys(delShown(), from, key);
  if (!keys) return false;
  delPin = { key, page: delPage };
  delGroup(keys, picks.has(from));
  usedGroup();
  return true;
}
/** "Tick all N" on the list's page, or "Untick all" when all of them are ticked. */
function delTickAll() {
  const keys = pageKeys(delShown());
  delGroup(keys, !keys.every((k) => picks.has(k)));
}
/** Ticks or unticks these, in screen order while there is room: still at most PER for one yes. */
function delGroup(keys, on) {
  const next = applyTicks(picks, keys, on, PER - ticked().length);
  for (const k of keys) if (next.has(k)) picks.add(k); else picks.delete(k);
  sentBar = backBar = null;
  say(`${ticked().length} ticked. Up to ${PER} at a time.`);
  render();
}

// ---- ticking with the mouse, as in Google Photos and the Finder (after v57, the owner's wish): Cmd-click, Shift-click
// anywhere on a tile, and a drag across tiles (the lasso). In Choose and in Delete (still at most PER there).
/** The page of ticks in view, or null: step 1's grid or step 3's list. */
function ticker() {
  if (step === 1) return { grid: 'grid', list: gridPage(), ticks: sel, room: Infinity, pin: pin?.page === page && pin.sort === sort ? pin.key : null, setPin: (key) => { pin = { key, page, sort }; } };
  if (step === 3) return { grid: 'dgrid', list: delShown(), ticks: picks, room: PER - ticked().length, pin: delPin?.page === delPage ? delPin.key : null, setPin: (key) => { delPin = { key, page: delPage }; } };
  return null;
}
/** After ticks changed by hand: the bars go, as after any tick. */
function ticksChanged() {
  if (step === 1) { sentBar = groupBar = null; plus = null; } else { sentBar = backBar = null; say(`${ticked().length} ticked. Up to ${PER} at a time.`); }
  render();
}
/**
 * A click with Cmd (Ctrl elsewhere) or Shift anywhere on a tile: the picture and the caption too, never opening it.
 * Cmd ticks or unticks that one. Shift ticks from the anchor (the last one clicked on this page); with no anchor, it
 * ticks that one. Either way it is the anchor then. Shift+Space on a tick comes here too.
 */
function modClick(e) {
  if (!(e.shiftKey || e.metaKey || e.ctrlKey) || e.altKey) return;
  const m = ticker();
  const li = m && e.target.closest?.(`#view ul[data-key="${m.grid}"] > li[data-key]`);
  if (!li) return;
  e.preventDefault(); // the box keeps its state until drawn again; nothing opens
  e.stopPropagation();
  const key = li.dataset.key;
  if (!m.list.find((x) => x.key === key)?.can) return;
  if (e.shiftKey && (step === 1 ? tickRange(key) : delRange(key))) return;
  const on = e.shiftKey || !m.ticks.has(key);
  if (!on) m.ticks.delete(key); else if (!m.ticks.has(key) && m.room > 0) m.ticks.add(key);
  m.setPin(key);
  ticksChanged();
}
let lasso = null; // while the mouse is down on a grid: { x, y (page), grid, base (the ticks before), room, keys (ticked by it), el (drawn) }
let swallow = false; // the click that ends a drag opens nothing
const DRAG = 6; // px before a press becomes a drag
function lassoStart(e) {
  if (e.pointerType !== 'mouse' || e.button !== 0 || lasso || dialog) return;
  const m = ticker();
  if (!m || !e.target.closest?.(`#view ul[data-key="${m.grid}"]`) || e.target.closest('button:not(.pic), select, a')) return;
  lasso = { x: e.clientX + scrollX, y: e.clientY + scrollY, grid: m.grid, base: new Set(m.ticks), room: m.room, keys: [], el: null };
}
function lassoMove(e) {
  const l = lasso;
  if (!l || e.pointerType !== 'mouse') return;
  const at = { x: e.clientX + scrollX, y: e.clientY + scrollY };
  if (!l.el) {
    if (Math.hypot(at.x - l.x, at.y - l.y) <= DRAG) return;
    l.el = h('div', { class: 'lasso', 'aria-hidden': 'true' });
    document.body.append(l.el);
    getSelection()?.removeAllRanges();
  }
  e.preventDefault();
  const box = boxOf(l, at);
  Object.assign(l.el.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
  const m = ticker();
  const grid = document.querySelector(`#view ul[data-key="${l.grid}"]`);
  if (!m || m.grid !== l.grid || !grid) return lassoEnd();
  const can = new Map(m.list.map((x) => [x.key, x.can]));
  const tiles = [...grid.querySelectorAll(':scope > li[data-key]')].map((li) => {
    const r = li.getBoundingClientRect();
    return { key: li.dataset.key, can: !!can.get(li.dataset.key), left: r.left + scrollX, top: r.top + scrollY, right: r.right + scrollX, bottom: r.bottom + scrollY };
  });
  const touched = lassoKeys(box, tiles);
  const next = applyTicks(l.base, touched, true, l.room); // never unticks: what was ticked stays
  for (const x of m.list) if (x.can) { if (next.has(x.key)) m.ticks.add(x.key); else m.ticks.delete(x.key); }
  l.keys = touched.filter((k) => next.has(k));
  if (step === 1) { sentBar = groupBar = null; plus = null; } else sentBar = backBar = null;
  render();
}
/** Mouse up: after a drag, the bar with Undo in Choose ("N ticked, from X to Y."), and the click that follows opens nothing. */
function lassoEnd() {
  const l = lasso;
  lasso = null;
  if (!l?.el) return;
  l.el.remove();
  swallow = true;
  setTimeout(() => { swallow = false; });
  if (!l.keys.length) return;
  usedGroup();
  if (step !== 1 || l.keys.length < 2) return ticksChanged(); // one: as a single click, no bar
  const list = gridPage();
  const keys = list.filter((x) => l.keys.includes(x.key)).map((x) => x.key);
  const size = (k) => list.find((x) => x.key === k)?.size ?? 0;
  seq += 1;
  groupBar = { keys, on: true, was: new Set(keys.filter((k) => l.base.has(k))), text: GROUP.range(keys.length, true, size(keys[0]), size(keys.at(-1))), back: null, seq };
  render();
}
addEventListener('click', (e) => {
  if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); return; }
  modClick(e);
}, true);
addEventListener('pointerdown', lassoStart, true);
addEventListener('pointermove', lassoMove, true);
addEventListener('pointerup', lassoEnd, true);
addEventListener('pointercancel', lassoEnd, true);
addEventListener('dragstart', (e) => { if (e.target.closest?.('#view ul.grid')) e.preventDefault(); }, true); // a picture is not dragged away
const TRASH = 'https://photos.google.com/trash';
/** Nothing else can be deleted until the user has looked and everything was read again. */
function lockView(l) {
  const extra = l.state === 'trashed' ? l.extra : 0;
  const n = notice;
  return [
    main('lock', 'one', h('div', { class: 'msg stop halt', role: 'alert' }, h('div', { class: 'body', style: 'gap:18px' },
      h('div', { class: 'line g16', style: 'flex-wrap:nowrap' }, h('span', { class: 'c-stop' }, mark('stop', 52)), h('div', { class: 'stack g4' }, h('h1', null, extra ? 'Look in the trash.' : 'Look in the trash first.'),
        h('p', { class: 'big' }, extra ? `This video is in the Google Photos trash, but ${extra === 1 ? 'another item' : `${extra} other items`} appeared there at the same time. If you did not delete ${extra === 1 ? 'it' : 'them'} yourself, restore ${extra === 1 ? 'it' : 'them'} there.` : 'It is not certain that this video is in the Google Photos trash.'))),
      h('div', { class: 'row' }, h('span', { class: 'pt' }, thumbOf(l.key)), h('div', { class: 'stack g4' }, h('strong', null, l.fileName), h('span', null, [l.size ? gb(l.size) : '', Number.isFinite(videos.get(l.key)?.timestamp) ? day(videos.get(l.key).timestamp) : ''].filter(Boolean).join(', ')), h('span', null, 'It is not tried again by itself.')))))),
    n ? (n.action === 'photos' && photosOpen === false ? foot(note(`${n.title} ${n.text}`), 'photos7', 'Open Google Photos', openPhotos) : foot(note(`${n.title} ${n.text}`), 'relook', 'Try again', () => { notice = null; opened = true; cameBack(); }))
      : h('footer', { class: 'foot' }, note('When you come back, the list is read again.'), link('btn', 'Open the trash', TRASH, { 'data-f': 'opentrash', onclick: () => { opened = true; } })),
  ];
}

// ---- start
addEventListener('picture-failed', render);
addEventListener('resize', render);
addEventListener('keydown', (e) => {
  // A held key never answers for the next videos too, now that the keyboard stays on the answer.
  if (e.repeat && ['Enter', ' '].includes(e.key) && e.target.closest?.('[data-f=wbare],[data-f=wtick]')) { e.preventDefault(); return; }
  // Right after an answer in the player, any key only ends the moment (Enter or Space do not answer again). Tab still moves on.
  if (stamp && !e.metaKey && !e.ctrlKey && !e.altKey && !['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'].includes(e.key) && !document.querySelector('dialog[open],:popover-open')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) endStamp(); return; }
  if (!(watching || pairing) || e.altKey || e.metaKey || e.ctrlKey || document.fullscreenElement || /^(INPUT|SELECT)$/.test(e.target.tagName) || document.querySelector('dialog[open],:popover-open')) return;
  const act = { Escape: leaveWatch, ArrowLeft: () => turnTo(-1), ArrowRight: () => turnTo(1) }[e.key];
  if (act && (watching || e.key === 'Escape')) { e.preventDefault(); e.stopPropagation(); return act(); } // also after a click on the player, which would seek
  if (watching && e.key === ' ' && !e.target.closest?.('button,a,summary,video')) { e.preventDefault(); if (!e.repeat) togglePlay(); }
}, true);
addEventListener('beforeunload', (e) => { if (busy && !['signin', 'list', 'one'].includes(busy.kind)) e.preventDefault(); });
addEventListener('focus', () => { watchPhotos().then(cameBack); });
addEventListener('visibilitychange', () => { if (!document.hidden) render(); cameBack(); }); // the live line was not redrawn while hidden
chrome.tabs.onRemoved.addListener(watchPhotos);
chrome.tabs.onUpdated.addListener((id, change) => { if (change.url || change.status === 'complete') watchPhotos(); });
setInterval(() => { if (channel && !busy) { render(); settle(); } }, 15_000); // YouTube is asked again now and then
// Each second: the live line counts on, and YouTube is asked again while it has something:
// every minute in the first hour after the upload, then every 5 minutes, after 6 hours every 15 (askEvery).
// settle() asks only when nothing else runs (no upload, no delete, no question open) and nothing is being asked.
setInterval(() => {
  if (!channel) return;
  if (liveShown && !document.hidden) render(); // asking goes on while hidden (the tab title follows it); drawing does not
  if (ytWaiting && !busy && !dialog && !asking && !askFailed && Date.now() - askedAt >= ytEvery) settle();
}, 1000);
await dropKeeps();
records = await allRecords();
marks = await allMarks();
notes = await allTrash();
shiftUsed = !!(await chrome.storage.local.get(SHIFT_TIP).catch(() => ({})))[SHIFT_TIP];
await watchPhotos();
render();
const since = Date.now();
const back = await yt.restore(CLIENT_ID, (e) => {
  log(`Sign-in was not restored after ${Math.round((Date.now() - since) / 1000)} s. Reason: ${e?.message ?? e}`);
  signNote = { title: 'Please sign in again.', text: 'Your last sign-in could not be restored.' };
});
restoring = false;
if (!channel) {
  channel = back;
  if (channel) { signNote = null; log(`Signed in to "${channel.title}" again.`); entered(); if (!params.get('key')) settle(); }
}
render();
