import * as photos from './lib/photos.js';
import * as yt from './lib/youtube.js';
import { streamToSession, probeSession, StopError } from './lib/transfer.js';
import { getRecord, setRecord, removeRecord, allRecords, allMarks, setMark, allGoing, setGoing, dropKeeps, setTrash, allTrash, exclusive, forgetYouTubeStored, forgetYouTube, forgetAll, finishCounts, forgetStale } from './lib/records.js';
import { runQueue, putBackPlan } from './lib/queue.js';
import { trashOne, trashSeveral, movedReasons, lookAgain, openEnds } from './lib/trash.js';
import { CLIENT_ID, OPEN_SOURCE, PRIVACY_URL, STORE_BUILD, ALBUM_LINKS } from './config.js';
import { askRemove, askFinish } from './ui/account.js';
import { askMove as askMoveDialog } from './ui/move.js';
import { h, icon as mark, button, link, picture, broken, draw, ask, askDelete, askDeleteMany, askChoice, ring } from './ui/dom.js';
import { gb, length, clock, day, count, sentLine, timeLeft, plainReason, plainError, isoLength, copiesStay, onlyCopies, PLAYER, READING, doneWords, initial, stoppedWords, STOPPED, BACK, NOCOPY, START, PHOTOS_WAIT, PHOTOS_ROW, stayWords, nextWords, STAYS, SHARED_DEL, halfNote, movingSub, LANES, PLACED_MS, videoLeft } from './ui/text.js';
import { allowPlayer, makePlayer, playInWindow, whyNotPlaying, makeClip, endClip } from './ui/player.js';
import { rowState, placeOf, shownPlace, gridPicks, stepTwoWords, gate, canCopy, factsFor, differs, stopTally } from './ui/rows.js';
import { VIS, visName, chosenVis, visibility } from './lib/gate.js';
import { GROUP, READY, COUNTER, MOVE_ASK, backWords } from './ui/text.js';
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
let photosSigned = null; // on the start screen: the Google Photos tab is signed in (v58)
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
const baseAt = new Map(); // key -> when its Google Photos address was read (see freshBase)
let goBar = null; // the bar in step 2 right after the grid's Move (item 15): { keys, seq }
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
let going = new Map(); // key -> { at, taken }: sent to Move to YouTube, waits in step 2 for the yes there (0.16.0). Kept over a reload.
let notes = new Map(); // what was sent to the trash, and whether it was cleared up
let pick = null; // the one video being deleted on its own
const picks = new Set(); // ticked to delete in the list, on any page (option A, 29 Nov: one yes for all of them)
let many = null; // a delete of several under way: { n, index, went, stop }
let batch = null; // how the last delete of several ended: { t, went, n, at, name, why, byYou, out }
let trashed = null; // the last one that is in the trash: { fileName, size }
const trashedHere = []; // keys put in the trash in this visit, for the iPhone steps
const trashedInfo = new Map(); // key -> { fileName, size } of each one put in the trash in this visit
const putInTrash = (t) => { trashed = t; trashedInfo.set(t.key, { fileName: t.fileName, size: t.size }); if (!trashedHere.includes(t.key)) trashedHere.push(t.key); };
let opened = false; // the user went to look in the trash
let listNote = '';
let delPage = 0;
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
let signedTab = null; // the Google Photos tab the ready check found signed in (review 0.16.0, item 6)
async function photosTab() {
  const given = Number(params.get('tab'));
  const tabs = await chrome.tabs.query({ url: 'https://photos.google.com/*' });
  // The signed-in one the ready check used, never just the first: another tab may be signed out.
  const tab = tabs.find((t) => t.id === signedTab) ?? tabs.find((t) => t.id === given) ?? tabs[0];
  if (!tab) throw new StopError('Open photos.google.com in another tab first, then try again.');
  return tab.id;
}
async function watchPhotos() {
  const tabs = await chrome.tabs.query({ url: 'https://photos.google.com/*' });
  const open = tabs.length > 0;
  // Whether that tab is signed in: the start screen (v58) says it, and step 2 waits for it (owner's report, 29 Nov).
  const signed = open ? await photosSignedIn(tabs) : false;
  if (signed && notice?.action === 'photos') { notice = null; render(); settle(); } // the tab answers again: what stopped may start again (refresh audit)
  if (open === photosOpen && signed === photosSigned) return;
  photosOpen = open;
  photosSigned = signed;
  if (photosReady() && clip?.why && !clip.box) closeClip(); // a preview that failed while it was closed can be tried again
  if (signed && notice?.action === 'photos') notice = null; // what stopped is free to start again
  if (signed) for (const [k, d] of details) if (!d) details.delete(k); // what Google Photos did not answer is asked again (item 11)
  render();
  settle();
}
/** True when a Google Photos tab has its signed-in session: the same test as lib/photos.js. A tab that is still loading says no, and is asked again when it is done. */
async function photosSignedIn(tabs) {
  const given = Number(params.get('tab'));
  // The tab this page was opened from first, then the others. Each one answers within 20 s, or counts as no (item 7).
  for (const t of [...tabs].sort((a, b) => Number(b.id === given) - Number(a.id === given))) {
    const ask = chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: () => !!window.WIZ_global_data?.SNlM0e }).catch(() => []);
    const [res] = await Promise.race([ask, new Promise((r) => { setTimeout(() => r([]), 20_000); })]);
    if (res?.result === true) { signedTab = t.id; return true; }
  }
  signedTab = null;
  return false;
}
/** True when a Google Photos tab other than tabId is signed in too: it may be another account, so a "not known" from one tab erases nothing. */
async function otherSignedIn(tabId) {
  const tabs = (await chrome.tabs.query({ url: 'https://photos.google.com/*' })).filter((t) => t.id !== tabId);
  const ask = (t) => Promise.race([chrome.scripting.executeScript({ target: { tabId: t.id }, world: 'MAIN', func: () => !!window.WIZ_global_data?.SNlM0e }).catch(() => []), new Promise((r) => { setTimeout(() => r([]), 20_000); })]);
  return (await Promise.all(tabs.map(ask))).some(([res] = []) => res?.result === true);
}
/** A Google Photos call said the tab is signed out (v59): shown until the next good check (the tab loads, or the window gets the focus). */
const signedOutSeen = (e) => { if (/Not signed in to Google Photos/.test(e?.message ?? '') && photosSigned !== false) { photosSigned = false; render(); } };
/** Google Photos can be read: a tab is open, and it is not known to be signed out. */
const photosReady = () => !!photosOpen && photosSigned !== false;
/** Known not to be ready: no Google Photos tab, or a signed-out one. Null (not checked yet) is not this. */
const photosOff = () => photosOpen === false || (!!photosOpen && photosSigned === false);
/** Why Google Photos is not ready, in the approved words (v59). */
const photosOffWords = () => (photosOpen ? PHOTOS_ROW.outLabel : 'No Google Photos tab is open.');
// A signed-out tab is shown in front to sign in there; a second tab would be signed out too.
const openPhotos = () => { notice = null; render(); return photosOpen && photosSigned === false ? showPhotos() : chrome.tabs.create({ url: 'https://photos.google.com/', active: false }).then(() => setTimeout(watchPhotos, 1500)); };
/** On the start screen: shows the Google Photos tab that is open but not signed in, or opens one in front, to sign in there. */
async function showPhotos() {
  const [tab] = await chrome.tabs.query({ url: 'https://photos.google.com/*' });
  if (tab) { await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {}); } else await chrome.tabs.create({ url: 'https://photos.google.com/' });
  setTimeout(watchPhotos, 1500);
}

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
      signedOutSeen(e);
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
  if (n !== step) hold3 = hold2 = null; // coming back to a step sorts it again
  dropStamp(); sentBar = null; putBar = null; backBar = null; groupBar = null; goBar = null;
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
  // A notice (the daily limit, 3 in a row) stays up, but what is with YouTube is still checked under it (review 0.16.0, item 10).
  // Only new reading of the library waits for it.
  if (!channel || giving || (busy && busy.kind !== 'copy')) return;
  loadFacts();
  // A page short of videos to sort reads on by itself, as "Read more videos" does; beside an upload too (item 18).
  if (!notice && !watching && photosOpen && !sideRead && (!busy || busy.kind === 'copy') && shortPage()) return goTo(page);
  if (!notice && step === 1 && !started && photosOpen && (!busy || busy.kind === 'copy') && !sideRead) return goTo(0);
  if (!notice && heldRead && photosOpen && (!busy || busy.kind === 'copy') && !sideRead) { const { n, extra } = heldRead; heldRead = null; return goTo(n, extra); } // pressed while other work ran
  // Chosen videos not read yet are read beside an upload too, so step 3 and its pill are never short of them (refresh audit).
  if (!notice && (step === 3 || [...going.keys()].some((k) => !videos.has(k) && !records.has(k))) && photosReady() && dueToRead().length && !lock() && (!busy || busy.kind === 'copy') && !sideRead) readMarked();
  if (busy) return;
  cameBack(); // the trash re-check, when it had to wait for other work (refresh audit)
  const own = moved().filter((x) => x.v.record.channel === channel.id);
  const out = own.filter((x) => ['sent', 'proc'].includes(x.st.s) || ytUnreported(x));
  const waits = out.length > 0;
  const fresh = own.some((x) => x.st.s === 'sent' && !asked.has(x.v.record.id)); // listed since YouTube was asked
  // Never while a delete waits for its yes; never two questions at once (askYouTube keeps to one).
  if (!asking && !askFailed && !dialog && (fresh || waits && Date.now() - askedAt >= askGap(out))) askYouTube();
  // Step 2's choices are read at the start too, whatever step is shown, so its pill and list are right (review 0.16.0, item 9): above.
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
    const n = plainError(e.message);
    log(`Sign-in failed: ${e.message}`);
    // Still signed in (a Switch channel that was closed): not "You are not signed in yet." (review 0.16.0, item 23).
    if (channel && n.action === 'signin' && n.kind === 'info') { signNote = null; say(n.text); render(); return; }
    signNote = n;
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
    want = { resolve, problem: null, signed, parts: new Map([...(run ?? new Map())].map(([k, r]) => [k, r.part])) }; // how far each was when the pause began
    // While paused, step 2 is drawn again each second, so a tile still finishing its part turns to "Paused at N%" when it stops.
    const w0 = want; // the timer ends with this pause however it ends (a sign-in, Stop, or the page's own reset)
    w0.tick = setInterval(() => { if (want !== w0) { clearInterval(w0.tick); return; } if (step === 2 && !document.hidden) render(); }, 1000);
    say('Paused. Please sign in again.');
    render();
  }
  const w = want;
  await pausedUntil(w, sig);
  clearInterval(w.tick);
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
/** "Do not move it" for one that needs a look (review 0.16.0, item 4): it stays in Google Photos. Nothing changes on YouTube. */
const keepIt = () => {
  const k = pairing;
  const x = k && everything().find((y) => y.v.key === k);
  if (!x || x.p !== 'look' || ['ask', 'again'].includes(x.st.s)) return;
  return work('keep', 'Keeping it in Google Photos', () => exclusive(async () => {
    const r = await getRecord(k);
    if (r?.state !== 'uploaded') return;
    await setRecord(k, { ...r, kept: true });
    log(`${x.v.fileName}: not moved. It stays in Google Photos; the YouTube copy is not touched.`);
  })).finally(async () => { records = await allRecords(); if (pairing === k) leaveWatch(); render(); });
};
/** "Look again" in the pair of one that was not found. */
const lookAgain1 = () => { const k = pairing; if (k) findAgain([k], 'one').then(() => askYouTube()); };
/** "Move to YouTube again": the normal Move for this one video, a new upload. Its old record goes only after the yes. */
/** Rejected, failed or deleted on YouTube, or not listed there (review 0.16.0, item 4): it can be uploaded again. */
const badOnYT = (x) => x.p === 'look' && x.st.s === 'stop' && (() => { const vd = statuses.get(x.v.record?.id); return !vd || ['failed', 'rejected', 'deleted'].includes(vd.status?.uploadStatus); })();
async function moveAgain() {
  const key = pairing;
  const x = everything().find((y) => y.v.key === key);
  if (!x || !(x.st.s === 'again' && notFound.has(key) || badOnYT(x))) return;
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
  const counts = finishCounts(await allRecords(), { going: await allGoing(), marks: await allMarks() });
  const out = movedOut();
  dialog = true;
  let show = false;
  try { show = await askFinish(counts, out.total > 0 ? gb(out.total) : ''); } finally { dialog = false; }
  if (show) { pairing = watching = null; go(3); }
}
const menuItem = (f, kind, name, text, onclick, off = '') => h('button', { type: 'button', class: 'mi', 'data-f': f, onclick, disabled: !!off, title: off || null }, mark(kind, 22), h('span', null, h('b', null, name), h('small', null, text)));

// ---- one video, opened from its page
const openSingle = (key) => work('one', 'Reading one video', async () => {
  // Used once (review 0.16.0, item 8): a reload later starts from the list, not from this video again.
  if (params.has('key')) { params.delete('key'); history.replaceState(null, '', `app.html${params.size ? `?${params}` : ''}`); }
  const tabId = await photosTab();
  const d = await photos.getDetails(tabId, key);
  // Deleted here, or already in the trash: not brought back (item 8). Restored ones are shown as usual.
  if (notes.get(key)?.state === 'trashed' && !(await backFromTrash(tabId, key, d.fileName))) return;
  if ((await photos.trashList(tabId)).some((i) => i.contentId === d.contentId)) { log(`${d.fileName}: it is in the Google Photos trash, so it is not shown.`); return; }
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
      // Deleted here and read back from the trash, but Google Photos may still list it for a while (gap found 29 Nov):
      // it comes back only if Google Photos says it is out of the trash (restored). No-copy ones too, not only moved ones.
      if (notes.get(v.key)?.state === 'trashed' && !(await backFromTrash(tabId, v.key, v.fileName))) continue;
      if (place.get(v.key) === 'gone') place.delete(v.key); // restored
      if (!videos.has(v.key) || videos.get(v.key).single) { videos.set(v.key, v); baseAt.set(v.key, Date.now()); }
    }
    records = await allRecords();
    render();
    if (enough()) break;
  }
}
const backChecked = new Map(); // key -> restored (true) or not (false), asked once a visit
/** One this app moved to the trash is listed again: is it really back in the library? Asked of a third place, which says null for one in the trash. */
async function backFromTrash(tabId, key, name) {
  if (backChecked.has(key)) return backChecked.get(key);
  let back = false;
  try { back = (await photos.itemId(tabId, key)) !== null; } catch (e) { log(`${name ?? key}: listed again; not known whether it is out of the trash (${e?.message ?? e}). Not shown.`); }
  backChecked.set(key, back);
  log(back ? `${name ?? key}: out of the trash again (restored), so it is listed.` : `${name ?? key}: listed again, but it is in the trash. Not shown.`);
  return back;
}
let heldRead = null; // a Read more pressed while other work ran: { n, extra }
let sideRead = null; // reading the library while an upload runs (review 0.16.0, item 18): its AbortController
const goTo = (n, extra = 0) => {
  const from = items;
  const enough = () => items - from >= extra && gridList().filter((x) => x.v.listed).length >= (n + 1) * perPage(); // faded tiles fill a page too
  // In 0.16.0 choosing goes on while step 2 uploads: reading more is allowed then, beside the upload, never instead of it.
  if (busy && !['copy', 'list'].includes(busy.kind)) { heldRead = { n, extra }; render(); return; } // other work: read when it ends (refresh audit)
  if (busy?.kind === 'copy') {
    if (sideRead) return;
    const ctl = new AbortController();
    sideRead = ctl;
    render();
    return readMore(ctl.signal, enough).catch((e) => { log(`Reading videos stopped: ${e?.message ?? e}`); })
      .finally(() => { sideRead = null; page = n; render(); });
  }
  return work('list', 'Reading videos', (signal) => readMore(signal, enough).finally(() => { page = n; }));
};
/** Marked in an earlier visit, and not read from the library yet in this one. */
const unread = () => [...marks, ...going].filter(([k]) => !videos.has(k) && !records.has(k)).map(([k]) => k);
// Each chosen video not read from the list is looked for once a visit, and again after MARK_AGAIN_MS when Google Photos
// could not be asked. Never once for all (owner's report, 29 Nov: after a delete of 6, step 3 was empty while 2 more
// waited; they had not been read, and nothing read them until a reload).
const marksTried = new Map(); // key -> when it was last looked for
const MARK_AGAIN_MS = 30_000;
const dueToRead = () => unread().filter((k) => Date.now() - (marksTried.get(k) ?? 0) >= MARK_AGAIN_MS);
/** Not read yet: the ones not looked for in this visit; and, when nothing else is shown, every one (it is being read again). */
const stillUnread = (keys, shown) => keys.filter((k) => !marksTried.has(k) || !shown);
const readMarked = () => {
  if (busy?.kind !== 'copy') return work('list', 'Reading the marked videos', readMarkedNow);
  if (sideRead) return;
  const ctl = new AbortController();
  sideRead = ctl;
  render();
  return readMarkedNow(ctl.signal).catch((e) => { log(`Reading the chosen videos stopped: ${e?.message ?? e}`); }).finally(() => { sideRead = null; render(); });
};
const readMarkedNow = async (signal) => {
  const past = () => oldestRead < Math.min(...unread().map((k) => (marks.get(k) ?? going.get(k))?.taken ?? -Infinity)) - 3 * 86400_000;
  await readMore(signal, () => !unread().length || past());
  signal.throwIfAborted();
  // Not read from the list. A choice is erased only when Google Photos confirms the video is gone: it does not know it,
  // or it is in the trash (review 0.16.0, item 6). One still there is shown as it is; one that cannot be asked stays chosen.
  const left = dueToRead();
  if (!left.length) return;
  for (const k of left) marksTried.set(k, Date.now());
  setTimeout(() => settle(), MARK_AGAIN_MS + 500); // what could not be asked now is asked again then
  const tabId = await photosTab();
  let trash = null;
  let others; // whether another Google Photos tab is signed in: asked once per pass, only if needed
  for (const k of left) {
    signal.throwIfAborted();
    let d;
    try { d = await photos.getDetails(tabId, k); } catch (e) {
      if (!/returned no data/.test(e?.message ?? '')) { log(`A chosen video was not found in the list, and Google Photos could not be asked about it (${e?.message ?? e}). Its choice is kept.`); continue; }
      d = null;
    }
    if (d) {
      try { trash ??= new Set((await photos.trashList(tabId)).map((i) => i.contentId)); } catch (e) { log(`The trash was not read (${e?.message ?? e}). Its choice is kept.`); continue; }
      if (!trash.has(d.contentId)) { details.set(k, d); videos.set(k, { key: k, fileName: d.fileName, size: d.size, timestamp: d.timestamp, original: d.original, single: true }); continue; }
    }
    if (!d && (others ??= await otherSignedIn(tabId))) continue; // not known here, and another account's tab may be the right one: kept, asked again later
    log(`${d?.fileName ?? 'A chosen video'}: ${d ? 'it is in the Google Photos trash' : 'Google Photos does not know it any more'}, so its choice is forgotten.`);
    if (marks.has(k)) await remember(k, null);
    if (going.has(k)) await goTo2(k, null);
  }
};
// Google Photos' picture and play addresses expire (owner's reports, 29 Nov: after a while the next video stayed on its
// clock, or said "Google Photos has no preview of this one.", and a reload made it play). One older than BASE_MS, or one
// that failed, is read again for that one video before anything is said.
const BASE_MS = 40 * 60_000;
async function freshBase(key) {
  try {
    const item = await photos.getItem(await photosTab(), key);
    if (!item?.thumb) return null;
    const v = videos.get(key);
    if (v) videos.set(key, { ...v, thumb: item.thumb });
    baseAt.set(key, Date.now());
    return item.thumb;
  } catch (e) { log(`A new Google Photos address was not read (${e?.message ?? e}).`); return null; }
}
const baseOf = async (v) => (v.thumb && Date.now() - (baseAt.get(v.key) ?? 0) < BASE_MS ? v.thumb : (await freshBase(v.key)) ?? v.thumb);
async function loadThumbs(list) {
  const need = list.map((x) => x.v).filter((v) => v.thumb && !thumbs.has(v.key));
  if (!need.length || !photosOpen) return;
  for (const v of need) thumbs.set(v.key, null);
  const tabId = await photosTab();
  const got = await photos.getThumbnails(tabId, need.map((v) => v.thumb), 'w384-h216-c');
  need.forEach((v, i) => thumbs.set(v.key, got[i]));
  // The ones that did not come: their addresses may have expired. Read again once, at most a page.
  const missed = need.filter((v, i) => !got[i]).slice(0, 24);
  if (missed.length) {
    const again = [];
    for (const v of missed) { const b = await freshBase(v.key); if (b) again.push([v.key, b]); }
    const got2 = again.length ? await photos.getThumbnails(tabId, again.map(([, b]) => b), 'w384-h216-c') : [];
    again.forEach(([k], i) => { if (got2[i]) thumbs.set(k, got2[i]); });
  }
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
    const p0 = st.s === 'again' && notFound.has(v.key) ? 'look' : p;
    // "Do not move it" on one that needs a look (review 0.16.0, item 4): it stays in Google Photos, never in Delete.
    const p1 = full.record?.kept === true && full.record.state === 'uploaded' && ['look', 'working', 'youtube'].includes(p0) ? 'stays' : p0;
    // After Stop, what is still ticked waits to continue in step 2: in step 1 it is a faded "Going to YouTube" tile.
    out.push({ v: full, st, p: shownPlace(p1, { queued: queued.has(v.key), ticked: sel.has(v.key), running: !!run?.has(v.key), marked: !full.record && marks.has(v.key), going: going.has(v.key) }) });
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
/**
 * Append, don't reorder (design spec 1, 29 Nov): while a step is on screen its order is kept, and a video that arrives joins
 * the end, so nothing ticked or running moves to another page. `hold` is { keys } in screen order, or null for the plain order.
 */
function frozen(list, hold) {
  if (!hold) return list;
  const at = new Map(hold.keys.map((k, i) => [k, i]));
  const known = list.filter((x) => at.has(x.v.key)).sort((a, b) => at.get(a.v.key) - at.get(b.v.key));
  const added = list.filter((x) => !at.has(x.v.key));
  for (const x of added) hold.keys.push(x.v.key);
  return [...known, ...added];
}
let hold3 = null; // step 3's order while it is on screen; sorted again when the user comes back to it
let hold2 = null; // step 2's order while it uploads
/** Step 3: what is on YouTube first, then what has no copy; while step 3 is on screen, in the order it was first shown. */
const delRows = (all = everything()) => frozen([...onYouTube(all), ...bareRows(all)], step === 3 ? (hold3 ??= { keys: [] }) : null);
/** What step 3 holds, as its pill counts it. */
// The same as the heading (review 0.16.0, item 16); the chosen ones not read yet only while the page says it is reading them.
const delCount = (all = everything()) => { const n = delRows(all).length; return n + stillUnread([...marks.keys()].filter((k) => !records.has(k) && !videos.has(k)), n > 0).length; };
/** The videos of the last move in this visit (v55): the last run, and what it was moved with before a Stop. Not kept over a reload. */
const thisMove = () => new Set([...runKeys, ...(stopBatch?.keys ?? [])]);
const moved = (all = everything()) => all.filter((x) => x.v.record?.state === 'uploaded');
const toCopy = (all = everything()) => all.filter((x) => x.p === 'choose' && !decisionOf(x));
function pile(all = everything()) { // step 1
  const by = sort !== 'new' ? (x) => x.v.size ?? 0 : (x) => x.v.timestamp ?? 0;
  const first = (x) => Number(x.v.key === single?.key);
  return toCopy(all).sort((a, b) => first(b) - first(a) || by(b) - by(a));
}
const ORDER = ['look', 'lost', 'moving', 'ready', 'working', 'stays'];
/** Step 2: what needs you first. A video that is still ticked after a stop waits here (shownPlace), and is faded in step 1. */
function moveRows(all = everything()) {
  const at = (x) => (x.st.s === 'up' || x.st.s === 'pause' && run?.get(x.v.key)?.text !== 'waiting' ? -1 : runKeys.indexOf(x.v.key));
  // While moving (v56, E55): the two being sent come first, then what waits, then the rest.
  const order = run ? ['moving', ...ORDER.filter((p) => p !== 'moving')] : ORDER;
  return frozen(all.filter((x) => ORDER.includes(x.p))
    .sort((a, b) => order.indexOf(a.p) - order.indexOf(b.p) || (a.p === 'moving' ? at(a) - at(b) : 0) || bySize(a, b)), run && step === 2 ? (hold2 ??= { keys: [] }) : null);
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
  putBar = null; goBar = null; // its Undo is for before the upload: once it starts, the bar goes
  if (!waiting(everything()).length) stopBatch = null; // a new start: nothing from an earlier Stop waits
  const byKey = new Map(list.map((v) => [v.key, v]));
  let total = list.reduce((n, v) => n + v.size, 0);
  const startedAt = Date.now();
  const lastText = new Map();
  // Two at a time (v56): what each one being sent has sent so far, and which of these are on YouTube.
  let before = 0; let sent = 0;
  const sending = new Map(); // key -> bytes of it so far
  const upHere = new Set();
  watching = pairing = null; closePlayer(); step = 2; scrollTo(0, 0); toMain();
  // Review 0.16.0, item 1: each keeps its step-2 entry, now with who can watch it and its title, until YouTube has it
  // (uploaded, or "cannot say"). A Stop, a failure, the daily limit or a reload never sends it back to Choose.
  for (const v of list) {
    queued.add(v.key); sel.add(v.key);
    await goTo2(v.key, { ...(going.get(v.key) ?? { at: new Date().toISOString(), taken: v.timestamp }), started: true, who: privacyOf(v.key), meta: metaFor.get(v.key) ?? null });
  }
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
          // One that did not upload is not counted as done: it leaves the bar's total (review 0.16.0, item 24).
          if (text.startsWith('Failed: ') || text === 'Stopped') total -= v.size; else before += v.size;
          sent += sending.get(key) ?? 0; sending.delete(key);
          if (text.startsWith('Failed: ')) failed.set(key, text.slice(8));
          if (text === 'Already uploaded') upHere.add(key);
          run.delete(key);
        } else {
          // `first`: when its first part was confirmed, and how much it was then, for its own time left.
          const was = run.get(key);
          // `moved`: when its part last went on, so a paused tile says "Paused" once it has stopped moving (item 5).
          run.set(key, { ...was, text, part, moved: part !== was?.part ? Date.now() : was?.moved, first: was?.first ?? (part !== undefined ? { at: Date.now(), part } : undefined) });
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
    // What is left waits in step 2. What did not arrive is tried again only when the user says so.
    for (const v of list) if (up.includes(v) || failed.has(v.key) || records.get(v.key)?.state === 'uncertain') { sel.delete(v.key); queued.delete(v.key); }
    for (const v of list) if (going.has(v.key) && ['uploaded', 'uncertain'].includes(records.get(v.key)?.state)) await goTo2(v.key, null);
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
async function askMove(only = null, before = null, also = []) {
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
    // Nothing carries over from the last Move: each starts from the Google Photos file name (owner, 30 Nov). Forget old saved words.
    chrome.storage.local.remove(TITLE_SET).catch(() => {});
    got = await askMoveDialog({
      sub: (left) => `${count(left.length)}, ${gb(left.reduce((t, v) => t + (v.size ?? 0), 0))}.`,
      options: WHO.map((o) => ({ ...o, name: visName(o.value) })),
      first: 'private', // never remembered
      warn: { public: MOVE_ASK.publicWarn },
      note: 'You choose each time you move. Once on YouTube, it cannot be changed here.',
      yes: (o, n) => MOVE_ASK.yes(n, o.name),
      group: MOVE_ASK.group,
      list: order, pic: thumbOf,
      shared: albums.done, hold: SHARED_WAIT,
    });
  } finally { dialog = false; albums.stop(); }
  if (!got || run || (busy && busy.kind !== 'list')) return;
  keys.splice(0, keys.length, ...keys.filter((k) => got.keys.includes(k))); // only what is still in the box moves
  if (!keys.length) return;
  if (before && !await before()) return;
  const who = got.who;
  for (const k of keys) { whoFor.set(k, who); metaFor.set(k, { title: got.titles.get(k), text: got.text }); }
  log(`${count(keys.length)} to move as ${visName(who)}.`);
  startMove([...keys, ...also.filter((k) => !keys.includes(k))]);
}
const TITLE_SET = 'titleSetting'; // where 0.16.0 and older kept the last Move's words; removed at each Move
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
    if (!here.has(v.key) && !(await otherSignedIn(tabId))) { place.set(v.key, 'gone'); log(`${v.fileName} is not in the Google Photos library. It may be in the trash.`); }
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
    while ((!busy || busy.kind === 'copy') && photosReady() && channel) {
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
        } catch (e) {
          log(`Could not read ${x.v.fileName}: ${e.message}`); signedOutSeen(e);
          // Asked again, never left at "Comparing the copies…" (review 0.16.0, item 11): when Google Photos is back, or in 30 s.
          const k = x.v.key;
          setTimeout(() => { if (details.get(k) === null) { details.delete(k); settle(); } }, 30_000);
          if (e instanceof StopError) break;
        }
      } else if (cur?.v.thumb && !big.has(cur.v.key)) {
        big.set(cur.v.key, null);
        let [src] = await photos.getThumbnails(await photosTab(), [cur.v.thumb], 'w640-h360-c').catch(() => [null]);
        if (!src) { const b = await freshBase(cur.v.key); if (b) [src] = await photos.getThumbnails(await photosTab(), [b], 'w640-h360-c').catch(() => [null]); } // expired: once more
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
  // Sent to Move to YouTube, not started (review 0.16.0, item 14): it waits for the yes, nothing is compared yet.
  if (p === 'ready') return out('up', 'c-yt', READY.tile, `${[gb(v.size), Number.isFinite(v.timestamp) ? day(v.timestamp) : ''].filter(Boolean).join(', ')}. It uploads after your yes in step 2.`);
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
  if (!details.get(v.key) && !photosReady()) return out('info', 'c-wait', PHOTOS_WAIT.head, photosOpen ? PHOTOS_WAIT.signedOut : PHOTOS_WAIT.shut);
  return details.has(v.key) && !details.get(v.key) && !loading ? out('info', 'c-wait', 'Not known now.', 'Google Photos did not give its facts.') : out('clock', 'c-yt', 'Not yet.', 'It is compared with Google Photos now.');
}

const clearUncertain = async () => {
  const x = everything().find((y) => y.v.key === pairing);
  if (x?.st.s !== 'ask') return;
  if (!await ask('Is it really not on YouTube?', `Only continue if YouTube Studio does not show “${x.v.fileName}”. It then goes back to step 1.`, 'It is not there')) return;
  await work('clear', 'Clearing one entry', async () => {
    await exclusive(() => removeRecord(x.v.key));
    records = await allRecords();
    pairing = null; // back in Choose as a plain tile: a tick does nothing by itself in 0.16.0 (review, item 28)
  });
};

// ---- 3. delete
async function remember(key, mark) {
  if (mark) marks.set(key, mark); else marks.delete(key);
  try { await setMark(key, mark); } catch (e) { log(`Not remembered: ${e?.message ?? e}`); }
}
/** Into step 2 to wait for the yes there (entry), or out of it (null). Nothing is uploaded. */
async function goTo2(key, entry) {
  if (entry) going.set(key, entry); else going.delete(key);
  try { await setGoing(key, entry); } catch (e) { log(`Not remembered: ${e?.message ?? e}`); }
}
/**
 * What should happen to a video: 'go' (sent to Move to YouTube: it waits in step 2), 'copy' (ticked in Choose),
 * 'bare' (sent to Delete), or null for nothing yet. Writes nothing to Google Photos.
 */
function decide(key, kind) {
  sel.delete(key);
  if (kind === 'copy') sel.add(key);
  if (kind === 'go') goTo2(key, { at: new Date().toISOString(), taken: videos.get(key)?.timestamp });
  else if (going.has(key)) goTo2(key, null);
  if (kind !== 'bare') { if (pick === key) pick = null; picks.delete(key); }
  const mark = kind === 'bare' ? { decision: 'bare', at: new Date().toISOString(), taken: videos.get(key)?.timestamp } : null;
  if (mark || marks.has(key)) remember(key, mark);
  settleSoon(); // a page may now be short of videos to sort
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
/** A no-copy video's shared albums, read now from Google Photos: true or false. Unknown albums stop it, as for a moved one. */
async function bareShared(key) {
  const d = await photos.getDetails(await photosTab(), key);
  details.set(key, d);
  if (!Array.isArray(d.sharedAlbums)) throw new Error(plainReason('shared albums unknown'));
  return d.sharedAlbums.length > 0;
}
/** Of these, the ones Google Photos has in its trash now (deleted here in another tab, or elsewhere). Read only. */
async function inTrashNow(keys) {
  const ids = new Set((await photos.trashList(await photosTab())).map((i) => i.contentId));
  return keys.filter((k) => { const c = details.get(k)?.contentId; return !!c && ids.has(c); });
}
/** Review 0.16.0, item 3: one already in the trash leaves step 3 and never goes back to Choose. Not counted as deleted by this app. */
async function dropTrashed(key) {
  if (!records.has(key) && marks.has(key)) await remember(key, null);
  videos.delete(key); place.set(key, 'gone'); picks.delete(key);
  if (pick === key) pick = null;
  log(`${videoName(key) || key}: it is already in the Google Photos trash, so it is not shown any more.`);
}
const TRASHED_ALREADY = 'Nothing was deleted. It is already in the trash.';
/**
 * What the last checks would refuse, found before the question where it can be (review 0.16.0, item 27): the same words
 * as trashOne, which still checks everything again after the yes. Null when nothing is seen.
 */
async function holdBefore(v) {
  const d = details.get(v.key);
  if (d && !d.contentId) return 'Nothing was deleted. Google Photos did not give enough information.';
  if (d && (d.fileName !== v.fileName || d.size !== v.size)) return 'Nothing was deleted. Its name or size is not what you were shown.';
  const q = await navigator.locks?.query?.().catch(() => null);
  if (q?.held?.some((l) => l.name === 'video-offload')) return 'Another Videos Off My Phone page is busy. Wait for it or close it.';
  return null;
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
  } else {
    // A no-copy one: its shared albums are read now too, so the question names the album (29 Nov: it was refused unwarned).
    try { shared = await bareShared(key); } catch (e) { pick = null; notice = plainError(`Nothing was deleted. ${e?.message ?? e}`); return render(); }
    if (pick !== key) return;
  }
  // Already in the trash: said before the yes, and it leaves the list (review 0.16.0, item 3).
  try {
    if ((await inTrashNow([key])).length) { await dropTrashed(key); notice = plainError(TRASHED_ALREADY); return render(); }
  } catch (e) { log(`The trash was not read before the question: ${e?.message ?? e}`); } // trashOne reads it again before anything is sent
  const hold = await holdBefore(v);
  if (hold) { pick = null; notice = plainError(hold); return render(); }
  if (pick !== key) return;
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
    [`${copiesStay(kind === 'moved' ? 1 : 0, 1)}It goes to the Google Photos trash, where you can restore it for 30 days. ${kind === 'moved' ? 'YouTube does not give back the original file.' : 'Then it is gone.'} `, shared ? [albumWords(key, 'ask'), ' '] : '', `${seen?.actual === 'public' ? 'Anyone can watch the YouTube copy. ' : ''}It can leave your iPhone too, when Google Photos syncs there.`], 'Delete from Google Photos');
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
    } catch (e) {
      if (/It is already in the trash\./.test(e?.message ?? '')) await dropTrashed(key);
      throw e;
    } finally {
      notes = await allTrash(); opened = false;
      pick = null;
      if (kind === 'moved') learn(key, details.get(key), last ? last.video : statuses.get(record.id));
    }
    if (r.state === 'trashed') {
      if (kind === 'moved') await remembered(key); else { await remember(key, null); videos.delete(key); place.set(key, 'gone'); }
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
  const list = ticked();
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
  if (list.length < 2 || list.length !== keys.length) return;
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
  // The no-copy ones: their shared albums are read now, so the question can name them (as checkCopy does for the moved ones).
  for (const i of items) {
    if (i.what.kind !== 'bare') continue;
    try { i.shared = await bareShared(i.v.key); } catch (e) { return nope(i.v.key, `${i.v.fileName}: ${e?.message ?? e}`); }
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
    i.pub = seen.actual === 'public';
  }
  // Already in the trash: said before the yes, and they leave the list (review 0.16.0, item 3).
  try {
    const gone = await inTrashNow(items.map((i) => i.v.key));
    if (gone.length) { for (const k of gone) await dropTrashed(k); return nope(gone[0], `${videoName(gone[0])}: It is already in the trash.`); }
  } catch (e) { log(`The trash was not read before the question: ${e?.message ?? e}`); }
  for (const i of items) {
    const hold = await holdBefore(i.v);
    if (hold?.startsWith('Another')) { notice = plainError(hold); return render(); }
    if (hold) return nope(i.v.key, `${i.v.fileName}: ${hold.slice(21)}`);
  }
  if (!keys.every((k) => picks.has(k))) return;
  const n = items.length;
  const nBare = n - moved.length;
  const nShared = items.filter((i) => i.shared).length;
  const rowsShown = items.map(({ v, what, shownAs, shared, pub }) => ({
    pic: thumbOf(v.key), name: v.fileName, size: gb(v.size), safe: what.kind === 'moved', shared: !!shared, album: shared ? albumWords(v.key, 'tile') : null, albumName: shared ? albumName(v.key) : null, pub: what.kind === 'moved' && !!pub,
    facts: [gb(v.size), Number.isFinite(v.timestamp) ? day(v.timestamp) : '', v.duration > 0 ? length(v.duration) : ''].filter(Boolean).join(', '),
    copy: what.kind === 'moved' ? `On YouTube, ${shownAs}. Checked just now.` : 'It has no YouTube copy.',
  }));
  const ok = await askDeleteMany(`Delete these ${n} from Google Photos?`, rowsShown,
    `${copiesStay(moved.length, n)}They go to the Google Photos trash, where you can restore them for 30 days. ${onlyCopies(nBare)}${nShared ? `${SHARED_DEL.ask(nShared, n)} ` : ''}They are deleted one by one, and it stops at the first problem. They can leave your iPhone too, when Google Photos syncs there.`,
    `Delete ${n} from Google Photos`);
  if (!ok || !keys.every((k) => picks.has(k)) || (busy && busy.kind !== 'list')) return;
  for (const i of items) i.what.sharedOk = i.shared === true; // each one only as that question said it, no-copy ones too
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
          if (kind === 'moved') await remembered(key); else { await remember(key, null); videos.delete(key); place.set(key, 'gone'); }
          putInTrash(what);
          many.went += 1;
        }
        if (out.state === 'refused' && /It is already in the trash\./.test(out.error?.message ?? '')) await dropTrashed(key);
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
    words: COUNTER.full(gb(total), out.length),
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
    if (at !== 'kept') { if (records.has(key)) await remembered(key); else { await remember(key, null); videos.delete(key); place.set(key, 'gone'); } }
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
// The page tries two sizes for up to 8 seconds each, so this is longer than both.
const STREAM_MS = 20_000;
function closeClip() { endClip(clip?.box); clip = null; }
async function playClip(key, start = true) {
  closeClip();
  const mine = clip = { key, box: null, why: null };
  render();
  const give = (why) => { if (clip === mine) { closeClip(); clip = { key, box: null, why }; say(why); render(); } };
  // Owner's report, 29 Nov: the play button stayed on its clock for good. A Google Photos tab that does not answer
  // (asleep in the background, or stuck) left it waiting for ever. Now the clock lasts at most STREAM_MS, then it says so.
  const late = setTimeout(() => { if (clip === mine && !mine.box) { log(`Preview of ${key}: no answer in ${STREAM_MS / 1000} s.`); give('It did not play here.'); } }, STREAM_MS);
  try {
    const v = videos.get(key) ?? everything().find((x) => x.v.key === key)?.v;
    const base = v?.thumb ? await baseOf(v) : null;
    let url = base ? await photos.getStream(await photosTab(), base) : null;
    if (!url && base && clip === mine) { const b2 = await freshBase(key); if (b2) url = await photos.getStream(await photosTab(), b2); } // expired: once more
    if (clip !== mine) return;
    if (!url) return give(v?.thumb ? 'Google Photos has no preview of this one.' : 'Google Photos has not listed it yet.');
    const box = await makeClip(key, `Google Photos: ${v.fileName ?? 'video'}`, url, (m) => { log(`Preview of ${v.fileName ?? key}: ${m}`); give('It did not play here.'); }, start);
    if (clip !== mine) { endClip(box); return; }
    mine.box = box;
    render();
    // The video itself can stall too: no first frame and no error. Then it says so in the same time.
    const vid = box.querySelector('video');
    setTimeout(() => { if (clip === mine && vid && vid.readyState === 0 && !vid.error) { log(`Preview of ${v.fileName ?? key}: nothing arrived in ${STREAM_MS / 1000} s.`); give('It did not play here.'); } }, STREAM_MS);
  } catch (e) {
    log(`Preview: ${e?.message ?? e}`);
    signedOutSeen(e);
    give('It did not play here.');
    watchPhotos(); // the tab may have been closed: then the reason says so
  } finally { clearTimeout(late); }
}
function photosSide(v, start = true, tag = h('span', { class: 'tag' }, 'Google Photos')) {
  const mine = clip?.key === v.key ? clip : null;
  const key = { class: 'scr', 'data-key': `gp-${v.key}`, 'data-deep': true };
  if (mine?.box) return h('div', key, mine.box.isConnected ? h('div', { 'data-key': mine.box.dataset.key, 'data-keep': '' }) : mine.box, tag);
  // Owner's report, 29 Nov: with the Google Photos tab closed the player only said "It did not play here.", and the app
  // looked stuck. Now the reason comes first, in the approved v59 words, with "Open Google Photos" (as step 2's footer has).
  const off = photosOff() && place.get(v.key) !== 'gone';
  if (off) return h('div', key, picture(big.get(v.key) ?? thumbs.get(v.key)), tag, h('div', { class: 'ctl why2' }, h('span', null, photosOffWords()), button(`gpopen-${v.key}`, 'txt', 'Open Google Photos', openPhotos)));
  return h('div', key, picture(big.get(v.key) ?? thumbs.get(v.key)), tag,
    mine?.why || (!v.thumb && place.has(v.key)) ? h('div', { class: 'ctl why2' }, h('span', null, mine?.why ?? (place.get(v.key) === 'gone' ? 'Not in your library. It may be in the trash.' : 'Google Photos gave no picture of it.')),
      mine?.why ? button(`gpagain-${v.key}`, 'txt', 'Try again', () => playClip(v.key, start)) : null, link('txt', 'Open in Google Photos', `https://photos.google.com/photo/${v.key}`))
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
  if (step !== 3) hold3 = null;
  if (step !== 2 || !run) hold2 = null;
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
  const photosNext = n.action === 'photos' && photosOff();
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
  ytEvery = channel ? askGap(all.filter((x) => x.v.record?.channel === channel.id && (['sent', 'proc'].includes(x.st.s) || ytUnreported(x)))) : 60_000;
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
    // "Nothing left" only once the whole library was read; with more to read, the count has a "+", as the page has (review, item 17).
    busy?.kind === 'list' || sideRead ? `${n1} so far` : started || n1 ? (n1 ? (nextToken !== null || !started ? `${n1.toLocaleString()}+ videos` : count(n1)) : nextToken !== null ? `${n1} so far` : 'Nothing left') : 'Not read yet',
    run ? (want ? 'Paused' : `${pct()}%`) : finding ? `Finding ${finding.keys.length}` : n2 ? `${n2} ${n2 === 1 ? 'needs' : 'need'} you` : askFailed ? 'Not known now' : waiting(all).length ? 'Stopped' : rows2.some((x) => x.p === 'ready') || unreadGoing(rows2.length > 0).length ? READY.pill(rows2.filter((x) => x.p === 'ready').length + unreadGoing(rows2.length > 0).length) : rows2.some(withYouTube) ? 'YouTube working' : rows2.some((x) => x.p === 'working') ? (photosReady() ? 'Comparing' : 'Waiting') : 'Nothing to do',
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
    // v59: an amber dot while Google Photos is not ready, and the label says why.
    const gp = photosReady() ? '' : photosOpen ? ` ${PHOTOS_ROW.outLabel}` : ` ${PHOTOS_ROW.shutLabel}`;
    $('av').classList.toggle('warn', !!gp);
    $('av').setAttribute('aria-label', `${channel.title}, signed in.${gp} Account menu`);
  }
  const out = movedOut();
  const won = $('won');
  won.hidden = !channel || !(out.total > 0);
  won.title = out.words;
  won.setAttribute('aria-label', out.words);
  draw(won, won.hidden ? [] : [ring(24, 9, 3, out.part), h('span', null, h('b', null, gb(out.total)), h('small', null, COUNTER.short))]);
  const off = midWork() ? 'Wait until the work is done.' : '';
  draw($('account'), channel ? [
    h('div', { class: 'who1' }, h('span', { class: 'av big', 'aria-hidden': 'true' }, $('av').textContent), h('span', { class: 'stack g4' }, h('strong', null, channel.title), h('span', { class: 'sm mute' }, 'Signed in to YouTube'),
      h('span', null, button('switch', 'btn sec sml', 'Switch channel', signInFresh, { disabled: !!off, title: off ? 'You can switch when the work is done' : null })))),
    photosRow(),
    signNote ? h('p', { class: 'why' }, signNote.title) : null,
    menuItem('signout', 'out', 'Sign out', 'Your list stays in this Chrome. Sign in again any time.', signOutNow, off),
    menuItem('revoke', 'no', 'Remove access', 'Google stops this app from using your channel.', removeAccess, off),
    STORE_BUILD ? null : [h('hr'), menuItem('finish', 'lib', 'Switching to the Web Store version?', 'What to finish here first. Only in this test copy.', finishFirst)],
    h('div', { class: 'pl sm' }, link('lnk', 'Privacy policy', PRIVACY_URL), ' · ', link('lnk', 'YouTube Terms of Service', TERMS)),
    h('p', { class: 'appver', 'data-f': 'version' }, VERSION),
  ] : []);
}

/** The start screen (v58): one design with the website. The picture is a drawn example, never the user's numbers. */
/** v59: the Google Photos row in the account menu. The start screen's words; never an account name. */
function photosRow() {
  const ok = photosReady() && photosOpen;
  return h('div', { class: `gprow${ok ? ' ok' : ''}`, role: 'status', 'data-f': 'gprow' },
    h('span', { class: 'gdot', 'aria-hidden': 'true' }),
    h('span', { class: 'stack g4' }, h('span', null, h('b', null, 'Google Photos:'), ` ${ok ? START.photosOk : photosOpen ? PHOTOS_ROW.out : START.photosShut}`),
      !ok && photosOpen ? h('span', { class: 'sm mute' }, PHOTOS_ROW.outText) : null,
      ok ? null : h('span', null, button('gpopen', 'btn sec sml', 'Open Google Photos', showPhotos))));
}
function startView() {
  const ph = photosSigned ? 'ok' : '';
  const phText = photosSigned ? START.photosOk : photosOpen ? START.photosOut : photosOpen === false ? START.photosShut : START.photosLook;
  return [h('main', { class: 'hello2', id: 'main', tabindex: '-1', 'data-key': 'm-start', 'data-deep': true },
    h('section', { class: 'say', 'data-key': 'say', 'data-deep': true },
      h('h1', null, START.head),
      h('p', { class: 'lede' }, h('b', null, START.news), ' ', START.what),
      h('ul', { class: 'ready', 'data-key': 'ready', 'data-deep': true },
        h('li', { class: ph, 'data-f': 'gp' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { role: 'status' }, h('b', null, 'Google Photos:'), ` ${phText}`),
          photosSigned || photosOpen === null ? null : button('openph', 'ghost', 'Open Google Photos', showPhotos)),
        h('li', null, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', null, h('b', null, 'YouTube:'), ' sign in below'))),
      button('signin', 'sgo', busy?.kind === 'signin' ? 'Continue in Google’s window…' : 'Sign in to YouTube', signInFresh, { disabled: !!busy }),
      h('div', { class: 'state' },
        signNote ? h('p', { class: 'why', role: 'alert' }, h('span', null, `${signNote.title} ${signNote.text}`), h('button', { type: 'button', class: 'txt', popovertarget: 'menu' }, 'Details')) : null,
        restoring && !busy ? h('p', { role: 'status' }, 'Signing you in quietly…') : null),
      h('p', { class: 'tip' }, START.tip),
      h('ul', { class: 'facts' }, START.facts.filter((t) => OPEN_SOURCE || t !== 'Open source').map((t) => h('li', null, t))),
      h('p', { class: 'small' }, 'Google asks for two permissions: tick both. By signing in you agree to the ', link('', 'YouTube Terms of Service', TERMS), '. ', link('', 'Privacy policy', PRIVACY_URL), '.')),
    storagePicture()),
  h('footer', { class: 'sfoot', 'data-key': 'sfoot' }, h('span', null, 'Google Photos and YouTube are trademarks of Google LLC. This app is not made or endorsed by Google.'), h('span', { 'data-f': 'version' }, VERSION))];
}
/** Your Google storage, with the big videos copied to your YouTube channel (0 GB, outside it), then deleted after your yes. Drawn once; it plays on through redraws. */
const TILES = ['t00', 't01', 't02', 't03', 't04', 't05'];
function storagePicture() {
  const tiles = TILES.map((t) => h('span', { class: 'stile', style: `background-image:url(art/${t}.webp)` }));
  const slots = TILES.map(() => h('span', { class: 'sslot' }));
  const gb = h('em', null, '11.2 GB');
  const ph = h('i', { class: 'sph' }, 'Photos', gb, h('span', { class: 'stiles' }, tiles));
  const back = h('i', { class: 'sback' }, h('span', null, 'Space back'));
  const del = h('div', { class: 'sdel', 'aria-hidden': 'true' }, h('span', null, 'Delete from Google Photos, after your yes'));
  const fig = h('figure', { class: 'art', role: 'img', 'aria-label': START.art, 'data-key': 'art', 'data-keep': true },
    h('div', { class: 'lbl', 'aria-hidden': 'true' }, 'Your Google storage'),
    h('div', { class: 'gbar', 'aria-hidden': 'true' }, h('i', { class: 'gm' }, 'Gmail'), h('i', { class: 'dr' }, 'Drive'), ph, back),
    del,
    h('div', { class: 'syt', 'aria-hidden': 'true' }, h('div', { class: 'lbl' }, 'Did you know?'), h('div', { class: 'zero' }, h('b', null, '0 GB'), h('span', null, START.zero)), h('div', { class: 'sslots' }, slots)));
  const copied = (i) => { slots[i].style.backgroundImage = tiles[i].style.backgroundImage; slots[i].classList.add('in'); tiles[i].classList.add('copied'); };
  const deleted = () => { tiles.forEach((t) => t.classList.add('gone')); gb.textContent = '1.9 GB'; ph.style.flexGrow = 1; back.style.flexGrow = 6; back.classList.add('on'); };
  const end = () => { tiles.forEach((_, i) => copied(i)); del.classList.add('on'); deleted(); };
  // Plays once, when it is first on screen. With reduced motion, or when it is drawn while hidden, it shows the end.
  requestAnimationFrame(() => {
    if (!fig.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) return end();
    tiles.forEach((t, i) => setTimeout(() => {
      const a = t.getBoundingClientRect(); const b = slots[i].getBoundingClientRect();
      if (!fig.isConnected || !a.width || !b.width) return copied(i);
      const f = h('span', { class: 'sfly', style: `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;background-image:${t.style.backgroundImage}` });
      document.body.append(f);
      const dx = b.left - a.left; const dy = b.top - a.top;
      f.animate([{ transform: 'none' }, { transform: `translate(${dx * 0.35}px, ${dy * 0.2 - 24}px) scale(1.25)`, offset: 0.35 }, { transform: `translate(${dx}px, ${dy}px) scale(${b.width / a.width}, ${b.height / a.height})` }],
        { duration: 900, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' }).finished.catch(() => {}).then(() => { copied(i); f.remove(); });
    }, 700 + i * 380));
    setTimeout(() => del.classList.add('on'), 700 + 5 * 380 + 1300);
    setTimeout(deleted, 700 + 5 * 380 + 2500);
  });
  return fig;
}

function pausedCheck() {
  return calm('paused', 'pause', 'c-wait', want.problem ? `Still paused. ${want.problem.title}` : 'Paused. Please sign in again.', `${want.problem ? `${want.problem.text} ` : ''}Use the same channel: ${channel.title}. Nothing is confirmed right now.`, foot([note('It carries on as soon as you are signed in.'), button('stop', 'btn sec', 'Stop', () => busy?.abort())], 'resume', 'Sign in to YouTube', resumeSignIn));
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
  if (decisionOf(x)) { go(3); watch(key); } else if (x.p === 'ready') go(2); else { go(x.p === 'youtube' ? 3 : 2); pair(key); }
}
/** "Move N to YouTube" in Choose (0.16.0): the ticked ones go to step 2 and wait for the yes there. Nothing uploads yet. */
function sendToMove() {
  if (dialog) return;
  const list = picked().move.filter((x) => !queued.has(x.v.key));
  if (!list.length) return;
  for (const x of list) decide(x.v.key, 'go');
  sentBar = groupBar = null;
  plus = null;
  log(`${count(list.length)} sent to Move to YouTube.`);
  go(2);
  // Undo on the step-2 bar, as Send to Delete has in Choose (review 0.16.0, item 15).
  seq += 1;
  goBar = { keys: list.map((x) => x.v.key), seq };
  render();
  focusOn('moveready');
}
/** "Back to Choose" for one ready video (review 0.16.0, item 15): nothing was sent, and the step-2 bar has Undo. */
async function readyBack(key) {
  if (!going.has(key) || going.get(key)?.started) return;
  await goTo2(key, null);
  pairing = null;
  seq += 1;
  putBar = { keys: [key], was: new Map(), went: new Map(), seq, ready: new Set([key]) };
  log('1 put back in Choose.');
  say(STOPPED.bar(1));
  render();
  focusOn('undoback');
}
/** Step 2's main button (0.16.0): who can watch is asked about the ready ones; stopped ones carry on with their earlier choice. */
function moveReady() {
  const all = everything();
  const rd = all.filter((x) => x.p === 'ready' && canCopy(x.st.s));
  const also = waiting(all).map((x) => x.v.key);
  if (!rd.length) { if (also.length) startMove(also); return; }
  askMove(rd, null, also);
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
/**
 * "Show" with Largest first | Newest first (owner: "the dropdown and cheveron looks bad"; design spec 4): two native radios
 * in a group, so the arrow keys move between them. Same words and the same effect as the dropdown had.
 */
function sortToggle() {
  const one = (v, text) => h('label', null, h('input', { type: 'radio', name: 'sort', value: v, checked: sort === v, 'data-f': `sort-${v}`,
    onchange: (e) => { if (!e.target.checked || sort === v) return; sort = v; page = 0; sentBar = groupBar = null; render(); focusOn(`sort-${v}`); } }), h('span', null, text));
  return h('div', { class: 'f sortf' }, h('span', { class: 'mute', 'aria-hidden': 'true' }, 'Show'),
    h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Show', 'data-f': 'sort', 'data-key': `sort-${sort}` }, one('big', 'Largest first'), one('new', 'Newest first')));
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
/** "Proceed with Delete" on that bar: the bar stays in step 3, so its Undo is still there (canvas v54). */
function goDelete() {
  const b = sentBar;
  go(3);
  if (b) { sentBar = b; render(); focusOn('undosend'); }
}
// ---- choosing many at once (v57, canvas version 60): Shift-click, Shift+Space and "Tick all on this page"
/** A video in the grid that can be ticked: not faded, and it can be moved. */
const canTick = (x) => !awayOf(x) && canCopy(x.st.s);
/** The page in view as it is now, in screen order: looked up when clicked, as kept elements keep their first handler. */
/**
 * Step 1's pages. Each holds perPage tiles in all, faded ones (in step 2 or 3) included, so its rows are full; faded ones
 * stay where they fall ("Keep them faded"), and a page with some has fewer left to sort (owner, 30 Nov: "Yes, full rows").
 */
function gridPages(grid = gridList()) {
  const per = perPage();
  const pages = [];
  for (let i = 0; i < grid.length; i += per) pages.push(grid.slice(i, i + per));
  return pages.length ? pages : [[]];
}
const pageOf = (key, pages = gridPages()) => Math.max(0, pages.findIndex((p) => p.some((x) => x.v.key === key)));
const moreLeft = () => !started || nextToken !== null; // more of the library not read yet
/** The page shown has fewer tiles than a page holds, while more of the library is unread: it is read on by itself. */
const shortPage = () => step === 1 && started && nextToken !== null && (gridPages()[page] ?? []).length < perPage();
let soon = null;
const settleSoon = () => { if (!soon) soon = setTimeout(() => { soon = null; settle(); }, 0); };
const gridPage = () => (gridPages()[page] ?? []).map((x) => ({ key: x.v.key, can: canTick(x), size: x.v.size ?? 0 }));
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
/**
 * "Do not move it" beside "Try again" (E18, approved 25 Nov 2026: "Yes, add both"): one that did not arrive
 * goes back to Choose without a tick. Only when YouTube holds nothing of it: with no upload record at once;
 * a half-sent one only after YouTube says it holds just part of it (as "Put them back in Choose", v53).
 * YouTube has all of it: it stays, as uploaded. YouTube no longer knows the upload: it is "Please look" and stays.
 * YouTube does not answer, or it was sent to another channel: nothing changes. Nothing is deleted anywhere.
 */
const dropLost = () => {
  const k = pairing;
  if (!k) return;
  let back = false;
  return work('putback', 'Putting it back in Choose', (signal) => exclusive(async () => {
    const name = videos.get(k)?.fileName ?? 'A video';
    const r = await getRecord(k);
    if (r && r.state !== 'sending') return; // on YouTube, or to be looked at: not for this button
    if (r) {
      // As the upload queue does: another channel, or no answer from YouTube, changes nothing (the error
      // shows as for any other work); a session YouTube says is gone is "Please look".
      if (r.channel !== channel?.id) throw new Error('An earlier upload was started on another channel.');
      let probe = { state: 'expired' };
      if (r.sessionUri) {
        try { probe = await probeSession({ sessionUri: r.sessionUri, size: r.size, token: await yt.getToken(CLIENT_ID, false), signal }); } catch (e) {
          signal.throwIfAborted();
          log(`${name}: YouTube did not answer about the half-sent upload (${e?.message ?? e}).`);
          throw new Error('YouTube did not answer. Nothing is confirmed right now.');
        }
      }
      if (probe.state === 'expired') { await setRecord(k, { ...r, state: 'uncertain' }); failed.delete(k); log(`${name}: YouTube no longer knows the upload, so it stays. Please look.`); return; }
      const plan = putBackPlan(r, probe, channel?.id, new Date().toISOString());
      if (plan.do === 'keep') { await setRecord(k, plan.record); failed.delete(k); log(`${name}: YouTube has all of it, so it stays.`); return; }
      if (plan.do !== 'drop') throw new Error('YouTube did not answer. Nothing is confirmed right now.');
      await removeRecord(k);
      log(`${name}: the half-sent upload is dropped (YouTube held ${probe.offset} of ${r.size} bytes).`);
    }
    failed.delete(k); sel.delete(k); queued.delete(k);
    if (going.has(k)) await goTo2(k, null); // its step-2 choice goes too (kept since review item 1), or it would stay "ready to move"
    log(`${name}: not moved. It is back in Choose, without a tick.`);
    back = true;
  })).finally(async () => { records = await allRecords(); if (back && pairing === k) leaveWatch(); render(); });
};
function backToChoose(keys) {
  const list = keys.filter((k) => marks.has(k) && !records.has(k) && notes.get(k)?.state !== 'trashed'); // never a trashed one (item 3)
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
/** The bar above step 3's footer: after Back to Choose, or the grid's send bar kept by "Proceed with Delete". */
function delSnack() {
  const b = backBar ?? sentBar;
  return h('div', { class: 'snackbox', role: 'status', 'data-key': 'dsnackbox', 'data-deep': true }, b ? h('div', { class: 'snack', 'data-key': `dsnack-${backBar ? 'b' : 's'}${b.seq}`, 'data-deep': true }, mark('check', 20),
    h('span', null, backBar ? BACK.bar(b.keys.length) : `${b.keys.length} sent to Delete with no YouTube copy, ${gb(b.size)}. Nothing is deleted yet.`),
    backBar ? button('undobare', 'txt', 'Undo', undoBackToChoose) : button('undosend', 'txt', 'Undo', undoSend)) : null);
}
function chooseView(all) {
  if (notice && !lastRun?.halted) return noticeView();
  const list = pile(all);
  const reading = busy?.kind === 'list' || busy?.kind === 'one' || !!sideRead;
  if (photosOpen === false && !list.length) return calm('nophotos', 'lib', 'mute', 'Open Google Photos first.', 'It opens in its own tab. Keep that tab open while you use this page.', foot(null, 'photos', 'Open Google Photos', openPhotos));
  // Right after an answer the video is held for a moment, though it has left the list.
  if (stamp && stamp.key === watching) return watchView(stamp.x, stamp.list);
  const seen = watching && list.find((x) => x.v.key === watching);
  if (seen) return watchView(seen, list);
  const more = !started || nextToken !== null;
  if (started && !list.length && !reading && !sentBar && !goBar) { // with the bar up, the grid stays, so Undo is there
    return more ? calm('none', 'search', 'mute', `No videos in the newest ${items.toLocaleString()} items.`, 'There may be some further back.', foot(null, 'keep', 'Keep reading', () => goTo(0)))
      : calm('none', 'check', 'mute', 'No videos left to choose.', 'Your whole library was read.', foot(null, 'tomove', 'Go to Move to YouTube', () => go(2)));
  }
  const grid = gridPages(gridList(all));
  const per = perPage();
  const pages = Math.max(1, grid.length);
  page = Math.min(page, pages - 1);
  const shown = grid[page] ?? [];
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
  const offMove = ticked.length ? '' : 'Tick at least one video first.'; // 0.16.0: it only sorts, as Send does, so also while uploading
  const offSend = bare.length ? '' : 'Tick at least one video first.';
  // One reason beside the buttons; a grey button always points at it, so it is there whenever one is grey.
  // Move only sorts now (0.16.0), so it is there with Google Photos off too; step 2 asks for Google Photos before uploading (review, item 22).
  const why = !ticked.length ? 'Tick at least one video first.' : offMove || offSend;
  const b = sentBar;
  if (groupBar && groupBar.keys.some((k) => sel.has(k) !== groupBar.on)) groupBar = null; // the ticks changed since
  const g = groupBar;
  const can = shown.filter(canTick).map((y) => y.v.key);
  const tip = !shiftUsed && ticked.length <= 1 ? GROUP.tip : '';
  return [
    main('copy', '', title(reading ? 'Reading your videos…' : 'Which videos should leave?', tip, [can.length > 1 ? button('tickpage', 'txt all', GROUP.all(can.every((k) => sel.has(k))), tickPage) : null, sortToggle()]),
      h('ul', { class: 'grid', 'data-key': 'grid', 'data-deep': true }, shown.map((y) => (awayOf(y) ? awayTile(y) : tile(y))), reading && shown.length < per ? Array.from({ length: Math.min(per - shown.length, 6) }, () => h('li', { 'aria-hidden': 'true' }, h('div', { class: 'skel' }))) : null)),
    // Keyed, so the bar is not drawn anew (and its region stays the same) while the page redraws.
    h('footer', { class: 'foot two', 'data-key': 'cfoot', 'data-deep': true },
      h('div', { class: 'snackbox', role: 'status', 'data-key': 'snackbox', 'data-deep': true }, b ? h('div', { class: 'snack', 'data-key': `snack-${b.seq}`, 'data-deep': true }, mark('check', 20),
        h('span', null, `${b.keys.length} sent to Delete with no YouTube copy, ${gb(b.size)}. Nothing is deleted yet.`),
        button('undosend', 'txt', 'Undo', undoSend), step === 1 ? button('godelete', 'txt', 'Proceed with Delete', goDelete) : null)
        : g ? h('div', { class: 'snack', 'data-f': 'groupbar', 'data-key': `snack-g${g.seq}`, 'data-deep': true }, mark('check', 20), h('span', null, g.text), button('undogroup', 'txt', 'Undo', undoGroup))
        // After the player's last answer, or Back, the promised Undo stays (review 0.16.0, item 20).
        : goBar ? h('div', { class: 'snack', 'data-key': `snack-go${goBar.seq}`, 'data-deep': true }, mark('check', 20), h('span', null, READY.stamp), button('undogo', 'txt', 'Undo', undoGo)) : null),
      h('span', { class: 'pg' }, turn('prev', 'Previous page', 'left', page === 0, () => { page = Math.max(0, page - 1); render(); }), h('span', null, where),
        turn('next', last ? 'Read more videos' : 'Next page', 'right', last && (!more || reading), () => { if (page + 1 < gridPages().length) { page += 1; render(); } else goTo(page + 1, 1); })), note(hints),
      why ? h('span', { class: 'why', id: 'why' }, why) : null,
      button('senddel', 'btn sec', bare.length ? `Send ${bare.length} to Delete, no copy` : 'Send to Delete, no copy', sendPicked, { disabled: !!offSend, 'aria-describedby': offSend ? 'why' : null }),
      button('copy', 'btn', ticked.length ? `Move ${ticked.length} to YouTube, ${gb(sum(ticked))}` : 'Move to YouTube', sendToMove, { disabled: !!offMove, 'aria-describedby': offMove ? 'why' : null })),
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
  if (key && step === 1 && nextToken !== null && started && photosOpen && (!busy || busy.kind === 'copy') && !sideRead && list.findIndex((x) => x.v.key === key) >= list.length - 3) setTimeout(() => { if ((!busy || busy.kind === 'copy') && !sideRead && watching) goTo(page, 1); });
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
  // Back right after an answer: its Undo moves to the grid's bar (review 0.16.0, item 20).
  const ans = said?.was?.key;
  if (one && ans && !sentBar && !goBar) {
    seq += 1;
    const ticks = new Set(said.was.tick ? [ans] : []);
    if (said.kind === 'bare' && marks.has(ans)) sentBar = { keys: [ans], size: videos.get(ans)?.size ?? 0, seq, ticks };
    else if (said.kind === 'copy' && going.has(ans)) goBar = { keys: [ans], seq, ticks };
  }
  if (one) page = pageOf(key);
  const same = !one || page === cameFrom?.page;
  pairing = null;
  watch(null);
  queueMicrotask(() => { scrollTo(0, same ? cameFrom?.y ?? 0 : 0); document.querySelector(`[data-f="watch-${key}"]`)?.focus({ preventScroll: same }); });
}
const MOMENT = 1000; // how long the layer shows after an answer, before the next video
/** An answer only marks or ticks: nothing is sent and Google Photos is not touched. */
/** True when the pressed button was drawn for another video than the one now open: the screen is behind, so the press does nothing. */
const notShown = (e) => !!e?.currentTarget?.dataset?.v && e.currentTarget.dataset.v !== watching;
function answer(kind, e) {
  if (e.detail > 1) return; // a double click would answer for the next video too
  if (notShown(e)) { log(`A press for ${e.currentTarget.dataset.v} came while ${watching} was open; nothing was ticked.`); return; }
  if (stamp) return endStamp(); // a press during the moment only ends it
  if (Date.now() < calmUntil) return; // the next video has only just come
  const key = watching;
  const list = pile();
  const at = list.findIndex((x) => x.v.key === key);
  if (at < 0) return;
  const x = list[at];
  const was = { key, tick: sel.has(key) };
  // 0.16.0: Move to YouTube sends it to step 2, as Skip sends it to Delete. Nothing uploads until the yes there.
  decide(key, kind === 'copy' ? 'go' : kind);
  // The next one, never one before it: the last one answered closes the player.
  const next = list[at + 1]?.v.key ?? null;
  const last = at === list.length - 1 && !moreLeft();
  const facts = [gb(x.v.size), Number.isFinite(x.v.timestamp) ? day(x.v.timestamp) : ''].filter(Boolean).join(', ');
  const text = kind === 'copy' ? READY.note(facts)
    : `Sent to Delete with no YouTube copy: ${facts}. Nothing is deleted until you say yes there.`;
  said = { text: last ? `${text} That was the last one.` : text, was, mini: key, kind };
  seq += 1;
  plus = kind === 'bare' ? { n: 1, seq } : null;
  if (next !== key) {
    // For a second the video stays, under a layer that says what happened; then the next one, or the grid.
    stamp = { key, x, list, kind, next, timer: setTimeout(endStamp, MOMENT) };
    if (next === null && moreLeft() && photosOpen && (!busy || busy.kind === 'copy') && !sideRead) goTo(page, 1); // the last one read: read on, the player carries on
    if (next === null) say(said.text); // the player closes, so it is said where it stays on the page
  }
  render();
}
/** The moment is over (or skipped): on to the next video, keeping the note with its Undo. */
function endStamp() {
  if (!stamp) return;
  // The last one read was answered and more is being read: the moment lasts until it is there.
  if (stamp.next === null && (busy?.kind === 'list' || sideRead) && step === 1) { clearTimeout(stamp.timer); stamp.timer = setTimeout(endStamp, 400); return; }
  const { next, list, key, kind, x } = stamp;
  dropStamp();
  if (step !== 1 || watching !== key) return render(); // the page moved on meanwhile
  calmUntil = Date.now() + CALM;
  const now = pile();
  const keep = said;
  const f = document.activeElement?.dataset?.f; // where the keyboard is: the answer just given, unless the user moved on
  const before = new Set(list.map((y) => y.v.key));
  const to = next === null ? now.find((y) => !before.has(y.v.key)) ?? null // newly read, if any
    : now.find((x) => x.v.key === next) ?? now[Math.min(Math.max(0, list.findIndex((x) => x.v.key === key)), now.length - 1)];
  if (to) { watch(to.v.key); said = keep; render(); if (f) focusOn(f); return; }
  // Nothing after it: back to the grid, with the same bar as the grid's own Send, so Undo and Proceed with Delete stay.
  if (kind === 'bare' && keep?.was) { seq += 1; sentBar = { keys: [key], size: x.v.size ?? 0, seq, ticks: new Set(keep.was.tick ? [key] : []) }; }
  if (kind === 'copy' && keep?.was) { seq += 1; goBar = { keys: [key], seq, ticks: new Set(keep.was.tick ? [key] : []) }; }
  leaveWatch();
  if (sentBar) focusOn('undosend'); else if (goBar) focusOn('undogo');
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
  if (notShown(e)) return;
  const key = watching;
  if (kind === 'bare') {
    // The one-video yes question, as from the list; the player stays if the user says no.
    const k = pick = key;
    trashIt().then(() => { if (pick !== k) picks.delete(k); render(); });
    return;
  }
  decide(key, 'go');
  listNote = READY.first;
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
  const held = stamp?.key === v.key ? stamp : null; // the moment right after an answer
  const nav = (f, label, sign, by, off) => h('button', { type: 'button', class: 'ib', 'data-f': f, 'aria-label': label, title: label, disabled: off, onclick: () => turnTo(by) }, mark(sign, 28));
  const facts = [v.size ? gb(v.size) : '', Number.isFinite(v.timestamp) ? day(v.timestamp) : '', v.duration > 0 ? length(v.duration) : ''].filter(Boolean).join(', ');
  const noCopy = can ? '' : st.s !== 'no' ? 'It cannot be moved now.' : v.original === false ? 'Google Photos does not hold the original, so it cannot be moved.' : `${st.meta.replace(/\.$/, '')}, so it cannot be moved.`;
  const W = three ? PLAYER.del : PLAYER.choose;
  const not3 = three ? (lock() ? 'Look in the trash first.' : otherwork()) : ''; // why Delete is grey here
  const line = said ? [said.mini ? h('span', { class: 'mini', 'aria-hidden': 'true' }, thumbOf(said.mini)) : null, h('span', null, said.text, said.was ? [' ', button('undo', 'txt', 'Undo', undoAnswer)] : null)]
    : h('span', null, three ? not3 || [noCopy, W.note].filter(Boolean).join(' ') : noCopy || BEFORE);
  // data-v: the video this button was drawn for. A press counts only for the video on screen (owner's report, 29 Nov).
  const reply = (kind, f, cls, text, off, pressed) => h('button', { type: 'button', class: cls, 'data-f': f, 'data-v': v.key, 'aria-pressed': pressed, 'aria-describedby': 'why', disabled: off, onclick: (e) => (step === 3 ? answer3(kind, e) : answer(kind, e)) }, text);
  const screen = photosSide(v, false, null);
  // A press on the layer, or any key, ends the moment early. The note below says the same in words.
  if (held) screen.append(h('div', { class: 'stamp', 'data-key': `stamp-${v.key}`, 'aria-hidden': 'true', onclick: endStamp }, h('span', { class: 'sk' }, mark('check', 30)), h('strong', null, held.kind === 'bare' ? 'Sent to Delete, no YouTube copy' : READY.stamp), h('span', null, held.next === null ? 'That was the last one.' : 'Next video in a moment')));
  return [
    main('watch', 'watch', h('div', { class: 'ttl' }, h('h1', null, W.title), h('span', { class: 'mute', title: v.fileName ?? null }, three ? `${facts}. ${W.facts}` : `${facts}. Video ${at + 1} of ${list.length}`), shut()),
      h('div', { class: 'film', 'data-key': 'film', 'data-deep': true }, nav('wprev', 'Previous video', 'left', -1, three || at === 0), screen, nav('wnext', 'Next video', 'right', 1, three || at >= list.length - 1))),
    // Keyed, so the note stays one live region while the videos change.
    h('footer', { class: 'foot ask3', 'data-key': 'wfoot', 'data-deep': true }, h('span', { class: 'mute sm side1', id: 'why', role: held?.next === null ? null : 'status', 'data-key': 'side1', 'data-deep': true }, line), // said once
      three ? button('wback', 'txt', NOCOPY.player, (e) => { if (e.detail > 1) return; const k = watching; backToChoose([k]); leaveWatch(); focusOn('undobare'); }) : null,
      reply('bare', 'wbare', three ? 'btn bare' : 'btn sec', W.bare, !!not3), reply('copy', 'wtick', 'btn', W.copy, !can, null)),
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
const withYouTube = (x) => x.p === 'working' && (x.st.s === 'proc' || ytUnreported(x) || x.st.s === 'sent' && !(askFailed && !asking) && cameNew.has(x.v.key));
/** Processed on YouTube, but its size or resolution is not reported yet (item 13): still with YouTube, and asked again. */
const ytUnreported = (x) => x.p === 'working' && x.st.s === 'yt' && !!details.get(x.v.key) && !ready.has(x.v.key) && !held.has(x.v.key) && asked.has(x.v.record?.id);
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
/** The share link of each shared album (v60), read once per visit from the album list, only when step 3 shows a video in one. Null until asked. */
let albumLinks = null;
function loadAlbumLinks() {
  if (!ALBUM_LINKS || albumLinks || !photosReady()) return; // B: the names show without links
  albumLinks = new Map();
  photosTab().then((t) => photos.getAlbumLinks(t)).then((m) => { albumLinks = m; render(); })
    .catch((e) => { log(`Album links not read: ${e.message}`); }); // the names show without links
}
/**
 * The first shared album of a video, named, as a link when it has a share link, and "and N more" (v60).
 * `kind` 'tile' cuts a long name to one line; 'ask' wraps it. A right-to-left name keeps its own direction (bdi).
 */
function albumWords(key, kind) {
  const d = details.get(key);
  const names = d?.sharedAlbums ?? [];
  const first = names[0];
  if (typeof first !== 'string' || !first.trim()) return kind === 'tile' ? SHARED_DEL.tile : SHARED_DEL.ask(1, 1);
  loadAlbumLinks();
  const url = albumLinks?.get(d.sharedKeys?.[0]);
  const name = url
    ? h('a', { class: `alb${kind === 'tile' ? ' cut' : ''}`, href: url, target: '_blank', rel: 'noreferrer', title: first, 'aria-label': SHARED_DEL.label(first), 'data-f': `album-${key}`, onclick: (e) => e.stopPropagation() }, h('bdi', null, first), mark('open', 12))
    : h('bdi', { class: kind === 'tile' ? 'albn cut' : 'albn', title: first }, first);
  const [before, after] = SHARED_DEL.named(kind, names.length - 1);
  return [before, h('span', { class: 'albq' }, '“', name, '”'), after]; // the quotes stay with the name
}
/** The first shared album's name, in quotes, with "and N more": a row of the delete question. Plain text (option B), never a link. */
function albumName(key) {
  const names = details.get(key)?.sharedAlbums ?? [];
  const first = names[0];
  if (typeof first !== 'string' || !first.trim()) return null;
  return [h('span', { class: 'albq' }, '“', h('bdi', { class: 'albn', title: first }, first), '”'), names.length > 1 ? ` and ${names.length - 1} more` : ''];
}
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
      // Still sending its current part while the other waits for the sign-in: it says so, not "Paused at 41%… 42%" (review, item 5).
      const at0 = want?.parts?.get(v.key);
      if (st.s === 'pause' && (!(part > (at0 ?? Infinity)) || Date.now() - (live.moved ?? 0) > 2000)) return out('up', `Paused at ${n}%`, 'c-wait', n);
      const sub = live.placed && Date.now() - live.placed < PLACED_MS ? LANES.placed : videoLeft({ size: v.size, part, first: live.first });
      return out('up', `Uploading ${n}%`, 'c-go', n, sub ? { sub } : {});
    }
    // After Stop (E57): what YouTube holds part of goes on in its own session.
    if (!live && st.s === 'cut') return out('up', STOPPED.tile, 'mute', undefined, { sub: STOPPED.tileSub, wrap: true });
    return out('up', 'Waiting', 'mute');
  }
  if (p === 'ready') return out('up', READY.tile, 'mute');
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
  if (!details.get(v.key) && !photosReady()) return out('info', PHOTOS_WAIT.tile, 'mute');
  return details.has(v.key) && !details.get(v.key) && !loading ? out('info', 'Not known now', 'mute') : out('clock', 'Comparing…', 'mute');
}
/**
 * The next step: Delete, or choosing more. The main button never counts videos from earlier moves (v55):
 * what this move sent to Delete, or "Proceed with Delete" with no number. When nothing from this move is there,
 * the way to step 3 is the quiet "Proceed with Delete: N from before". `text` is the footer's note.
 * Beside "Proceed with Delete", the quieter "Continue choosing" opens step 1 (owner: "Yes, both").
 */
function nextFoot(all, text, { sec = false, stays = false } = {}) {
  const mv = thisMove();
  const w = nextWords({ mine: onYouTube(all).filter((x) => mv.has(x.v.key)).length, total: delCount(all), stays });
  const left = [note([text, w.note].filter(Boolean).join(' ')), w.quiet ? button('tobefore', 'txt', w.quiet, () => go(3)) : null];
  if (w.main === 'delete' && w.text === 'Proceed with Delete') return h('footer', { class: 'foot two' }, left, button('contchoose', 'btn sec', 'Continue choosing', () => go(1)), button('todelete', 'btn', w.text, () => go(3)));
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
/** "N videos are ready to move." (0.16.0), the twin of step 3's "N videos are ready to delete." */
const readyHead = READY.head;
const of2 = (list, p) => list.filter((x) => x.p === p).length;
/** Step 2, with the bar after "Put them back in Choose" above its footer (not in the view of both copies). */
function moveView(all) {
  const out = moveBody(all);
  const f = pairing ? null : [out].flat(9).find((e) => e?.tagName === 'FOOTER');
  f?.prepend(h('div', { class: 'snackbox', role: 'status', 'data-key': 'psnackbox', 'data-deep': true }, putBar ? h('div', { class: 'snack', 'data-key': `psnack-${putBar.seq}`, 'data-deep': true }, mark('check', 20),
    h('span', null, STOPPED.bar(putBar.keys.length)), button('undoback', 'txt', 'Undo', undoBack))
    : goBar && !run ? h('div', { class: 'snack', 'data-key': `gsnack-${goBar.seq}`, 'data-deep': true }, mark('check', 20), h('span', null, READY.stamp), button('undogo', 'txt', 'Undo', undoGo)) : null));
  return out;
}
/**
 * "Put them back in Choose" (canvas v53): every video that waits to continue goes back to Choose, unticked.
 * The half-sent upload is dropped only when YouTube says it holds part of it; then a later Move starts over.
 * One YouTube holds whole is kept (as uploaded). One YouTube cannot say about is left as it is: it still waits.
 */
const putBack = () => work('putback', 'Putting them back in Choose', (signal) => exclusive(async () => {
  const keys = []; const was = new Map(); const went = new Map(); // went: their step-2 entries, for Undo
  // Ready to move (0.16.0): nothing was sent, so they just go back, unticked.
  const rd = everything().filter((x) => x.p === 'ready').map((x) => x.v.key);
  for (const key of rd) { await goTo2(key, null); keys.push(key); }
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
        if (going.has(key)) await goTo2(key, null);
        log(`${x.v.fileName}: YouTube has all of it, so it stays in Move to YouTube.`);
        continue;
      }
      if (plan.do === 'leave') { log(`${x.v.fileName}: it is not known what YouTube holds, so it still waits to continue.`); continue; }
      was.set(key, r);
      await removeRecord(key);
      log(`${x.v.fileName}: the half-sent upload is dropped (YouTube held ${probe.offset} of ${r.size} bytes). A later Move starts over.`);
    }
    sel.delete(key); queued.delete(key);
    if (going.has(key)) { went.set(key, going.get(key)); await goTo2(key, null); }
    keys.push(key);
  }
  records = await allRecords();
  if (keys.length) {
    seq += 1;
    putBar = { keys, was, went, seq, ready: new Set(rd) };
    log(`${count(keys.length)} put back in Choose.`);
    say(STOPPED.bar(keys.length));
  }
})).then(() => focusOn(putBar ? 'undoback' : 'continue'));
/** Undo on the bar after the grid's Move: the ones not started go back to Choose, as they were. */
function undoGo() {
  const b = goBar;
  goBar = null;
  if (!b) return;
  for (const k of b.keys) if (going.has(k) && !going.get(k)?.started) { goTo2(k, null); if (!b.ticks || b.ticks.has(k)) sel.add(k); }
  if (step === 1) render(); else go(1);
}
/** Undo on that bar: the same videos wait to continue again, the half-sent one with its upload as it was. */
const undoBack = () => work('putback', 'Undo: they wait again', () => exclusive(async () => {
  const b = putBar;
  putBar = null;
  if (!b) return;
  for (const key of b.keys) {
    if (await getRecord(key)) { log(`${videoName(key)}: changed since, so it stays in Choose.`); continue; } // never over a newer record
    if (b.ready?.has(key)) { if (!marks.has(key)) decide(key, 'go'); continue; }
    const r = b.was.get(key);
    if (r) await setRecord(key, r);
    if (b.went?.has(key)) await goTo2(key, b.went.get(key));
    sel.add(key); queued.add(key);
  }
  records = await allRecords();
  say(`${count(b.keys.length)} ${b.keys.length === 1 ? 'waits' : 'wait'} to continue again.`);
})).then(() => focusOn(document.querySelector('[data-f=moveready]') ? 'moveready' : 'continue'));
/** Sent to Move to YouTube earlier, and not read from the library yet in this visit (item 9). */
const unreadGoing = (shown = true) => stillUnread([...going.keys()].filter((k) => !videos.has(k) && !records.has(k)), shown);
function moveBody(all) {
  const list = moveRows(all);
  if (unreadGoing(list.length > 0).length && !run && !pairing) {
    return !photosReady() ? calm('bphotos2', 'lib', 'mute', photosOpen ? 'Google Photos is not signed in.' : 'Open Google Photos first.', photosOpen ? 'Sign in on the Google Photos tab, then try again.' : 'It opens in its own tab. Keep that tab open while you use this page.', foot(null, 'photos7', 'Open Google Photos', openPhotos))
      : calm('bread2', 'clock', 'mute', 'Reading your videos…', 'Looking for the ones you chose earlier.', foot(null, 'bread2', READY.button(unreadGoing(list.length > 0).length + of2(list, 'ready')), null, { off: READING.why }));
  }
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
    v = want ? { head: want.problem ? `Still paused. ${want.problem.title}` : 'Paused. Please sign in again.', sub: 'Nothing is lost.', n: p, isHeld: true, small: sentLine(progress), foot: foot([note(`Use the same channel: ${channel.title}.`), button('stop', 'btn sec', 'Stop', () => busy?.abort())], 'resume', 'Sign in to YouTube', resumeSignIn) }
      : { head: `Uploading ${count(progress.count)} to YouTube`, sub, n: p, small: sentLine(progress), foot: foot(note('Keep this tab and the Google Photos tab open.'), 'stop', 'Stop', () => busy?.abort(), { sec: true }) };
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
    const left = [note(halfNote(wait.filter((x) => x.st.s === 'cut').length)), button('putback', 'txt', backWords(wait.length), putBack, { disabled: !!off })];
    const cont = why?.action === 'photos' && photosOff() ? foot(left, 'photos3', 'Open Google Photos', openPhotos)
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
        : open && !photosReady() && !asking ? { head: PHOTOS_WAIT.head, sub: photosOpen ? PHOTOS_WAIT.signedOut : PHOTOS_WAIT.shut }
        : open ? { head: asking ? 'Asking YouTube…' : 'Comparing the copies…', sub: '' }
          : look + lost ? { head: `${count(look + lost)} ${look + lost === 1 ? 'needs' : 'need'} you.`, sub: '' }
            : sw ? { head: sw.head, sub: sw.sub, note: sw.note, stays: true }
              : sw2 ? { head: sw2.head, sub: sw2.sub, note: sw2.note }
                : { head: 'Nothing needs you here.', sub: wait.length ? '' : `${count(list.length)} ${list.length === 1 ? 'stays' : 'stay'} in Google Photos.` };
    v.foot = photosOpen === false && open ? foot(note(later), 'photos3', 'Open Google Photos', showPhotos, { warn: 'Google Photos is not open.' })
      : open && !photosReady() ? foot(note(later), 'photos3', 'Open Google Photos', showPhotos, { warn: 'Google Photos is not signed in.' })
      : nextFoot(all, v.note !== undefined ? [later, v.note].filter(Boolean).join(' ') : nf ? [goneNote, 'You can close this page and come back later.'].filter(Boolean).join(' ') : later, { sec: !!work_ && !nf, stays: !!v.stays });
    if (work_) {
      v.live = liveLine();
      if (withYT.some((x) => isSlow(x.v.record?.at))) v.slow = SLOW_NOTE;
    }
  }
  // Ready to move (0.16.0): one list with what waits after Stop, and one main button for both.
  const rd = of('ready');
  const allReady = rd.length && rd.length === list.length;
  if (rd.length && !run) {
    if (allReady) v = { head: readyHead(rd.length), sub: '' };
    const off = busy && busy.kind !== 'list' ? 'Wait a moment.' : '';
    const left = [wait.length ? note(halfNote(wait.filter((x) => x.st.s === 'cut').length)) : null, button('putback', 'txt', backWords(rd.length + wait.length), putBack, { disabled: !!off }),
      // "Nothing is confirmed right now" keeps its Try again beside Upload (review 0.16.0, item 12).
      !allReady && askFailed && !asking && !wait.length ? button('askagain', 'txt', 'Try again', askAgain, { disabled: !!off }) : null];
    v.foot = photosOff() ? foot(left, 'photos3', 'Open Google Photos', openPhotos, { warn: photosOffWords() })
      : foot(left, 'moveready', READY.button(rd.length + wait.length), moveReady, { off: off || (lastRun?.halted && notice?.kind === 'clock' ? 'Try again tomorrow.' : '') });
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
    // Mixed (0.16.0): the ready ones under their own heading.
    rd.length && !allReady ? h('div', { class: 'mix2', 'data-key': 'mix2', 'data-deep': true },
      h('ul', { class: 'grid five5', 'data-key': 'mgrid', 'data-deep': true }, list.filter((x) => x.p !== 'ready').map(moveTile)),
      h('h2', { class: 'sec2', 'data-key': 'readyhead' }, readyHead(rd.length)),
      h('ul', { class: 'grid five5', 'data-key': 'rgrid', 'data-deep': true }, rd.map(moveTile)))
      : h('ul', { class: 'grid five5', 'data-key': 'mgrid', 'data-deep': true }, list.map(moveTile))),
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
  const side = p === 'lost' && notice ? `${notice.title} ${notice.text}` : lost ? `It stays in Google Photos and cannot be deleted here. Changed its description on YouTube? Put back the line “${originalLine(v.fileName)}”, then look again.` : drift ? `Set it back to ${visName(vis.chosen)} in YouTube Studio, then check again.` : not || (can ? `${kept}The YouTube copy stays.` : '');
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
      lost ? [button('lookagain', 'btn sec', 'Look again', lookAgain1, { disabled: !idle }), button('moveagain', 'btn', 'Upload to YouTube again', moveAgain, { disabled: !idle || !!run })] : null,
      // Review 0.16.0, item 4: a way on for every "Needs a look".
      p === 'look' && !['ask', 'again'].includes(st.s) ? button('keepit', 'btn sec', 'Do not move it', keepIt, { disabled: !idle }) : null,
      !lost && badOnYT(x) ? button('moveagain', 'btn', 'Upload to YouTube again', moveAgain, { disabled: !idle || !!run }) : null,
      p === 'look' && !['ask', 'again'].includes(st.s) && !drift && !badOnYT(x) ? link('btn', 'Open YouTube Studio', studio, { 'data-f': 'studio' }) : null,
      p === 'lost' ? button('dropit', 'btn sec', 'Do not move it', dropLost, { disabled: !idle }) : null,
      // Ready to move (items 14, 15): back alone, with Undo on the step-2 bar, or uploaded alone after the usual question.
      p === 'ready' ? [button('pready-back', 'btn sec', BACK.one, () => readyBack(pairing), { disabled: !idle }), button('pready-move', 'btn', READY.button(1), () => { const y = everything().find((z) => z.v.key === pairing); if (y) askMove([y], null, []); } /* the one open when pressed: a kept button keeps its first handler */, { disabled: !idle || !!run })] : null,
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
  if (busy?.kind === 'check') return calm('checking', 'clock', 'mute', many ? 'Checking the copies once more…' : 'Checking the copy once more…', 'YouTube is asked now. Nothing is deleted yet.', foot(null, 'checking', READING.button, null, { off: 'This takes a moment.' })); // not "Deleting" beside "Nothing is deleted yet" (item 29)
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
    // Choices still being read count too (owner's report, 29 Nov: after a delete of 6 the list looked empty while 2 waited).
    const more = rows.length > 0 || stillUnread([...marks.keys()].filter((k) => !records.has(k) && !videos.has(k)), false).length > 0;
    const mine = () => trashedHere.slice(-8).map((k) => h('span', null, thumbOf(k)));
    const tap = () => h('i', { class: 'tap' });
    const COLORS = ['#6b8fb5', '#c9a36b', '#8fb07a', '#b57a8f', '#7a9fb0', '#c4b06b', '#7f86c4', '#b08a6b', '#6bb0a4'];
    const phone = (...kids) => h('div', { class: 'fone', 'aria-hidden': 'true' }, kids);
    const stepText = (n, ...kids) => h('p', null, h('b', null, String(n)), h('span', null, kids));
    const strong = (t) => h('strong', null, t);
    const out = movedOut();
    const gain = out.total > 0 ? h('div', { class: 'gain', title: out.words }, ring(34, 18, 5, out.part),
      h('span', { class: 'stack g4' }, h('strong', null, size > 0 ? [h('span', { class: 'c-safe' }, `+${gb(size)}`), ' · '] : null, `${gb(out.total)} ${COUNTER.long}`),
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
      foot(h('span', { class: 'mute sm' }, link('lnk', 'Open the trash', TRASH), ` to restore ${ph.it}, for 30 days.`), 'more3', more ? 'Back to the list' : 'Choose more videos', () => { trashed = null; if (more) { render(); settle(); toMain(); } else go(1); })];
  }
  if (notice) {
    const n = notice;
    const back3 = foot(null, 'backlist', 'Back to the list', () => { notice = null; render(); settle(); });
    if (n.title !== 'Nothing was deleted.') return noticeView();
    return calm('nothing', 'info', 'c-wait', n.title, n.text, n.action === 'photos' && photosOff() ? foot(null, 'photos5', 'Open Google Photos', openPhotos) : back3);
  }
  const seen = watching && bare.find((x) => x.v.key === watching);
  if (seen) return watchView(seen, null);
  const two = pairing && rows.find((x) => x.v.key === pairing && x.p === 'youtube');
  if (two) return pairView(two);
  if (stillUnread([...marks.keys()].filter((k) => !records.has(k) && !videos.has(k)), rows.length > 0).length) {
    return !photosReady() ? calm('bphotos', 'lib', 'mute', photosOpen ? 'Google Photos is not signed in.' : 'Open Google Photos first.', photosOpen ? 'Sign in on the Google Photos tab, then try again.' : 'It opens in its own tab. Keep that tab open while you use this page.', foot(null, 'photos6', 'Open Google Photos', openPhotos))
      : calm('bread', 'clock', 'mute', 'Reading your videos…', 'Looking for the ones you chose earlier.', foot(null, 'bread', READING.button, null, { off: READING.why }));
  }
  if (!rows.length) return calm('empty', 'info', 'mute', 'Nothing to delete yet.', 'Choose videos in step 1. They come here when they are ready.', foot(note(listNote), 'choose3', 'Choose videos', () => go(1)));
  const pages = Math.ceil(rows.length / PER);
  delPage = Math.min(delPage, pages - 1);
  const shown = rows.slice(delPage * PER, (delPage + 1) * PER);
  loadThumbs(shown).catch(() => {});
  loadBareAlbums(shown);
  const ticks = ticked(rows);
  const x = ticks.length === 1 ? ticks[0] : null; // one ticked: the path for one video
  const turn = (f, label, sign, by, off) => h('button', { type: 'button', class: 'ib', 'data-f': f, 'aria-label': label, disabled: off, onclick: () => { delPage = Math.max(0, delPage + by); sentBar = backBar = null; render(); } }, mark(sign, 20));
  const off = !ticks.length ? 'Tick the ones to delete.' : otherwork(); // the question lists every ticked one, so no page has to be looked at first (option A)
  const bareTicks = ticks.filter((y) => y.p === 'choose'); // only these can go back; ones on YouTube stay
  const ytTicks = ticks.length - bareTicks.length;
  // 0.16.1: the ticked count is split into chips, so the numbers add up to the one on Delete ("6 and 4 are 2 different
  // numbers and the distinction is not clear"). A chip with 0 is not shown; Undo sits in the no-copy chip.
  const brk = h('div', { class: 'brk', 'data-f': 'count3' }, h('span', { class: 'cnt' }, ticks.length ? NOCOPY.count(ticks.length, rows.length) : ofTicked(0, rows.length)),
    ytTicks ? h('span', { class: 'chip yt' }, mark('check', 16), NOCOPY.yt(ytTicks)) : null,
    bareTicks.length ? h('span', { class: 'chip nc' }, mark('skip', 16), NOCOPY.nc(bareTicks.length),
      button('putbackn', 'txt', NOCOPY.undo, (e) => { if (e.detail > 1) return; backToChoose(ticked(delRows()).filter((y) => y.p === 'choose').map((y) => y.v.key)); render(); focusOn('undobare'); }, { 'aria-label': NOCOPY.undoLabel(bareTicks.length) })) : null); // the ticks as they are when pressed: a kept button keeps its first handler
  return [
    main('del', '', title(`${count(rows.length)} ${rows.length === 1 ? 'is' : 'are'} ready to delete.`, '', rows.length > 1 ? delAllButton(rows, ticks) : null),
    h('ul', { class: 'grid three3', 'data-key': 'dgrid', 'data-deep': true }, shown.map(delTile))),
    h('footer', { class: 'foot' }, pages > 1 ? h('span', { class: 'pg' }, turn('dprev', 'Previous page', 'left', -1, delPage === 0), h('span', null, `Page ${delPage + 1} of ${pages}`), turn('dnext', 'Next page', 'right', 1, delPage >= pages - 1)) : null,
      listNote ? note(listNote) : brk, off ? h('span', { class: 'why', id: 'why' }, off) : null,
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
    h('input', { class: 'cb', type: 'checkbox', checked: on, 'data-f': `del-${v.key}`, 'aria-label': `Delete ${name}, ${when}, ${gb(v.size)}, ${there ? 'on YouTube' : NOCOPY.label}`, onclick: (e) => delClick(e, v.key) }),
    h('button', { type: 'button', class: 'pic', 'data-f': `watch-${v.key}`, 'aria-label': there ? `Look at both copies of ${name}, ${when}` : `Watch ${name}, ${when}`, onclick: () => (there ? pair(v.key) : watch(v.key)) }, thumbOf(v.key), v.duration > 0 ? h('span', { class: 'len' }, length(v.duration)) : null),
    h('span', { class: 'cap' }, h('b', null, gb(v.size)), there ? h('span', { class: 'line1 c-safe' }, mark('check', 16), 'On YouTube') : h('span', { class: 'line1 nc' }, mark('skip', 16), NOCOPY.status), inShared(v.key) ? h('span', { class: 'tsub wrap shd' }, mark('held', 14), h('span', null, albumWords(v.key, 'tile'))) : null)));
}
const bareAsked = new Set(); // no-copy ones whose albums were asked for in this visit
/** The shared albums of the no-copy ones on the page in view, read once, so their tiles warn as the moved ones do (29 Nov). */
function loadBareAlbums(list) {
  const need = list.filter((x) => x.p === 'choose' && !details.has(x.v.key) && !bareAsked.has(x.v.key));
  if (!need.length || !photosReady()) return;
  for (const x of need) bareAsked.add(x.v.key);
  (async () => {
    const tabId = await photosTab();
    for (const x of need) { try { details.set(x.v.key, await photos.getDetails(tabId, x.v.key)); } catch (e) { log(`${x.v.fileName}: its albums were not read (${e?.message ?? e}).`); } }
    render();
  })().catch(() => {});
}
/** A plain click on a tick in the list. With Cmd, Ctrl or Shift, modClick takes it first (v57, board E61). */
function delClick(e, key) {
  if (!e.target.checked) picks.delete(key); else picks.add(key);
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
/**
 * "Tick all N" in step 3 names the whole list, every page (option A, owner 29 Nov: "saying 6 of 8 would help, and also an
 * option to choose all 8"). "Untick all" when all of them are ticked. One yes then deletes them all; the question lists each.
 */
function delAllButton(rows, ticks) {
  const every = rows.every((y) => picks.has(y.v.key));
  return button('deltickall', 'txt all', GROUP.del(rows.length, every), delTickAll);
}
function delTickAll() {
  const keys = delRows().map((x) => x.v.key);
  delGroup(keys, !keys.every((k) => picks.has(k)));
}
/** "X of N ticked." under step 3's list: N is every video in step 3, on all pages. */
const ofTicked = (x, n) => `${x} of ${n} ticked.`;
/** Ticks or unticks these, in screen order. */
function delGroup(keys, on) {
  const next = applyTicks(picks, keys, on);
  for (const k of keys) if (next.has(k)) picks.add(k); else picks.delete(k);
  sentBar = backBar = null;
  say(ofTicked(ticked().length, delRows().length));
  render();
}

// ---- ticking with the mouse, as in Google Photos and the Finder (after v57, the owner's wish): Cmd-click, Shift-click
// anywhere on a tile, and a drag across tiles (the lasso). In Choose and in Delete.
/** The page of ticks in view, or null: step 1's grid or step 3's list. */
function ticker() {
  if (step === 1) return { grid: 'grid', list: gridPage(), ticks: sel, room: Infinity, pin: pin?.page === page && pin.sort === sort ? pin.key : null, setPin: (key) => { pin = { key, page, sort }; } };
  if (step === 3) return { grid: 'dgrid', list: delShown(), ticks: picks, room: Infinity, pin: delPin?.page === delPage ? delPin.key : null, setPin: (key) => { delPin = { key, page: delPage }; } };
  return null;
}
/** After ticks changed by hand: the bars go, as after any tick. */
function ticksChanged() {
  if (step === 1) { sentBar = groupBar = null; plus = null; } else { sentBar = backBar = null; say(ofTicked(ticked().length, delRows().length)); }
  render();
}
/**
 * A click with Cmd (Ctrl elsewhere) or Shift anywhere on a tile: the picture and the caption too, never opening it.
 * Cmd ticks or unticks that one. Shift ticks from the anchor (the last one clicked on this page); with no anchor, it
 * ticks that one. Either way it is the anchor then. Shift+Space on a tick comes here too.
 */
function modClick(e) {
  if (!(e.shiftKey || e.metaKey || e.ctrlKey) || e.altKey || e.target.closest?.('a')) return; // a link (v60) opens, and never ticks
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
    n ? (n.action === 'photos' && photosOff() ? foot(note(`${n.title} ${n.text}`), 'photos7', 'Open Google Photos', openPhotos) : foot(note(`${n.title} ${n.text}`), 'relook', 'Try again', () => { notice = null; opened = true; cameBack(); }))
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
// The 30-day rule, also here: the background may not have run since (records.js).
const stale = await forgetStale().catch((e) => { log(`The 30-day check did not run: ${e?.message ?? e}`); return null; });
if (stale?.records) log(`Forgot the YouTube details of ${count(stale.records)} not checked for 30 days. They are found on YouTube again after you sign in.`);
if (stale?.channel) log('The channel was not checked for 30 days. Please sign in again.');
await dropKeeps();
records = await allRecords();
marks = await allMarks();
going = await allGoing();
// Review 0.16.0, item 1: what was started from step 2 and is not on YouTube yet waits there to continue, with its choice.
for (const [k, e] of going) {
  if (!e.started) continue;
  if (['uploaded', 'uncertain'].includes(records.get(k)?.state)) { await goTo2(k, null); continue; }
  if (VIS.includes(e.who)) whoFor.set(k, e.who);
  if (e.meta && typeof e.meta === 'object') metaFor.set(k, e.meta);
  sel.add(k); queued.add(k);
}
notes = await allTrash();
// Another tab of this app sent videos to step 2 or 3, put them back, or uploaded: this tab shows the same (refresh audit).
let fromOther = null;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !Object.keys(ch).some((k) => /^(mark|go|upload):/.test(k))) return;
  clearTimeout(fromOther);
  fromOther = setTimeout(async () => {
    try {
      [marks, going, records] = await Promise.all([allMarks(), allGoing(), allRecords()]);
      render(); settle();
    } catch { /* read again with the next change */ }
  }, 300);
});
// Review 0.16.0, item 3: a delete made in another tab of this app. What it put in the trash leaves this tab's lists too.
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || busy?.kind === 'trash' || !Object.keys(ch).some((k) => k.startsWith('trash:'))) return; // this tab's own deletes are handled where they are made
  allTrash().then(async (n) => {
    notes = n;
    for (const [k, e] of n) if (e?.state === 'trashed' && videos.has(k) && !backChecked.get(k)) { videos.delete(k); place.set(k, 'gone'); picks.delete(k); sel.delete(k); }
    marks = await allMarks(); records = await allRecords();
    render();
  }).catch(() => {});
});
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
