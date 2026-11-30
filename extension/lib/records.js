// What was sent, kept in this browser only. One entry per Google Photos item.
//   sending   an upload was started; ask YouTube before starting another
//   uncertain YouTube could not say what happened; the user must look
//   uploaded  YouTube returned a video id
const name = (key) => `upload:${key}`;

const normalize = (r) => (r ? { state: 'uploaded', ...r } : null); // 0.1 had no state

export async function getRecord(key) {
  return normalize((await chrome.storage.local.get(name(key)))[name(key)]);
}
export async function setRecord(key, record) {
  await chrome.storage.local.set({ [name(key)]: record });
}
export async function removeRecord(key) {
  await chrome.storage.local.remove(name(key));
}
export async function allRecords() {
  const all = await chrome.storage.local.get(null);
  return new Map(Object.entries(all).filter(([k]) => k.startsWith('upload:')).map(([k, v]) => [k.slice(7), normalize(v)]));
}

// What the user decided: "bare" means delete it without a copy. A mark changes nothing in
// Google Photos. If it is lost, the video only shows up again in step 1.
export async function allMarks() {
  const all = await chrome.storage.local.get(null);
  return new Map(Object.entries(all).filter(([k, v]) => k.startsWith('mark:') && v?.decision === 'bare').map(([k, v]) => [k.slice(5), v]));
}
export async function setMark(key, mark) {
  if (mark) await chrome.storage.local.set({ [`mark:${key}`]: mark });
  else await chrome.storage.local.remove(`mark:${key}`);
}
// Sent to Move to YouTube (0.16.0, owner: "2 should include those marked to be moved"): it waits in step 2
// until the user says yes there. Nothing is uploaded yet. Kept over a reload, like a Delete choice.
export async function allGoing() {
  const all = await chrome.storage.local.get(null);
  return new Map(Object.entries(all).filter(([k, v]) => k.startsWith('go:') && v && typeof v === 'object').map(([k, v]) => [k.slice(3), v]));
}
export async function setGoing(key, entry) {
  if (entry) await chrome.storage.local.set({ [`go:${key}`]: entry });
  else await chrome.storage.local.remove(`go:${key}`);
}
/** "Keep" is no answer any more. Removes those marks, and only those. */
export async function dropKeeps() {
  const all = await chrome.storage.local.get(null);
  const old = Object.entries(all).filter(([k, v]) => k.startsWith('mark:') && v?.decision === 'keep').map(([k]) => k);
  if (old.length) await chrome.storage.local.remove(old);
  return old.length;
}

// What this app moved to the Google Photos trash:
//   sending  the call was about to be sent; whether it worked is unknown
//   trashed  read back from the trash. `extra`: other items appeared with it
//   kept     looked again: still in the library
//   gone     looked again: in neither place
// `seen` is set when the user has looked and everything was read again.
export async function setTrash(key, entry) {
  await chrome.storage.local.set({ [`trash:${key}`]: entry });
}
export async function allTrash() {
  const all = await chrome.storage.local.get(null);
  return new Map(Object.entries(all).filter(([k]) => k.startsWith('trash:')).map(([k, v]) => [k.slice(6), v]));
}

// ---- after "Remove access"
// What is kept of an upload record when the YouTube side is forgotten: the Google Photos
// side only, so nothing is moved twice. Anything else in a record is dropped.
const PHOTOS_SIDE = ['size', 'sha256', 'fileName', 'at', 'deletedAt'];
/**
 * Upload records without their YouTube details: no video id, channel, upload address or
 * who-can-watch. Each one touched gets `forgotten: true`. A finished upload stays
 * 'uploaded' (with no id, so it can never pass the gate); one that was still being sent
 * becomes 'uncertain', so it is never sent again by itself. Takes and returns key -> record.
 */
export function forgetYouTube(records) {
  const out = new Map();
  for (const [key, r] of records) {
    if (!r) continue;
    const keep = Object.fromEntries(PHOTOS_SIDE.filter((k) => r[k] !== undefined && r[k] !== null).map((k) => [k, r[k]]));
    out.set(key, { state: r.state === 'uploaded' ? 'uploaded' : 'uncertain', ...keep, forgotten: true });
  }
  return out;
}
/** Strips the YouTube details from every stored upload record. Marks and trash notes stay. */
export async function forgetYouTubeStored() {
  const next = forgetYouTube(await allRecords());
  await chrome.storage.local.set(Object.fromEntries([...next].map(([k, r]) => [name(k), r])));
  return next.size;
}
// ---- the 30-day rule (YouTube API policy III.E.4)
// YouTube details kept here (a video id, the channel, an upload address) must be read from YouTube
// again, or deleted, within 30 days. The app reads them again when it is opened (refind.js, after
// 25 days); this clean-up runs every day from the background, also when the app is not opened, and
// forgets what was not read for 30 days. A sign-in taken back on Google's own page is covered too:
// nothing can be read again then, so everything goes within 30 days. Nothing is ever deleted at
// YouTube or in Google Photos, and a forgotten one is found on the channel again after a sign-in.
export const STALE_MS = 30 * 86400_000;
const hasYouTube = (r) => !!(r && !r.forgotten && (r.id || r.channel || r.sessionUri));
/** Last read from YouTube: when it was found on the channel, else when it was sent. Unknown counts as old. */
const lastRead = (r) => Date.parse(r?.foundAt ?? r?.at);
/** The records whose YouTube details are over 30 days old, already forgotten (key -> record). */
export function staleYouTube(records, now = Date.now()) {
  const old = new Map();
  for (const [key, r] of records) {
    if (!hasYouTube(r)) continue;
    const t = lastRead(r);
    if (!Number.isFinite(t) || now - t > STALE_MS) old.set(key, r);
  }
  return forgetYouTube(old);
}
/**
 * The channel kept for signing in again (`channel`) is YouTube's too. `channelAt` is when YouTube last
 * gave it (each sign-in). An old one is removed, so the next visit asks to sign in. One kept by a
 * version before this rule gets its clock started now. Gives the storage changes: { set, remove }.
 */
export function staleChannel(store, now = Date.now()) {
  if (!store.channel) return { set: {}, remove: store.channelAt !== undefined ? ['channelAt'] : [] };
  const t = Date.parse(store.channelAt);
  if (!Number.isFinite(t)) return { set: { channelAt: new Date(now).toISOString() }, remove: [] };
  return now - t > STALE_MS ? { set: {}, remove: ['channel', 'channelAt'] } : { set: {}, remove: [] };
}
/**
 * Runs the 30-day rule on what is stored. Skipped (null) while a page uploads or deletes: it holds the
 * lock, and it is tried again the next day or at the next start. Gives { records, channel } counts.
 */
export async function forgetStale(now = Date.now()) {
  const go = async () => {
    const all = await chrome.storage.local.get(null);
    const recs = new Map(Object.entries(all).filter(([k]) => k.startsWith('upload:')).map(([k, v]) => [k.slice(7), normalize(v)]));
    const old = staleYouTube(recs, now);
    const ch = staleChannel(all, now);
    const set = { ...Object.fromEntries([...old].map(([k, r]) => [name(k), r])), ...ch.set };
    if (Object.keys(set).length) await chrome.storage.local.set(set);
    if (ch.remove.length) await chrome.storage.local.remove(ch.remove);
    return { records: old.size, channel: ch.remove.includes('channel') };
  };
  if (typeof navigator === 'undefined' || !navigator.locks) return go();
  return navigator.locks.request('video-offload', { ifAvailable: true }, (lock) => (lock ? go() : null));
}

/** Forgets every record of what was moved, marked, sent to Move to YouTube and deleted. The counter is 0 again. */
export async function forgetAll() {
  const all = await chrome.storage.local.get(null);
  const gone = Object.keys(all).filter((k) => /^(upload|mark|trash|go):/.test(k));
  if (gone.length) await chrome.storage.local.remove(gone);
  return gone.length;
}

/**
 * What is left to finish before switching to another copy of this app, from the records alone:
 * done (moved and deleted from Google Photos), left (moved, still in Google Photos),
 * sending (still uploading, or not known whether it arrived).
 */
export function finishCounts(records, { going = new Map(), marks = new Map() } = {}) {
  const c = { done: 0, left: 0, sending: 0 };
  for (const r of records.values()) {
    if (r?.state === 'uploaded') c[r.deletedAt ? 'done' : 'left'] += 1;
    else if (r?.state === 'sending' || r?.state === 'uncertain') c.sending += 1;
  }
  // The choices made in steps 1 to 3 that the new version cannot see either (review 0.16.0, item 21): in step 2, and sent to Delete.
  const ready = [...going.keys()].filter((k) => !records.has(k)).length;
  const toDelete = [...marks.keys()].filter((k) => !records.has(k)).length;
  if (ready) c.ready = ready;
  if (toDelete) c.toDelete = toDelete;
  return c;
}

/** Only one page may upload or delete at a time. */
export async function exclusive(task) {
  return navigator.locks.request('video-offload', { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error('Another Videos Off My Phone page is busy. Wait for it or close it.');
    return task();
  });
}
