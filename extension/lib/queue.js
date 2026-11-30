import { StopError } from './transfer.js';
import { VIS, chosenVis } from './gate.js';

/**
 * Uploads videos two at a time (v56): one lane takes the biggest waiting video, the other the smallest,
 * and each takes the next from its own end when it is done. One lane when only one is left.
 * `d` supplies every outside effect, so the rules can be tested without Google; `d.sizeOf(key)` gives
 * the size the order goes by. Never uploads a key twice on its own.
 * Failures are counted in the order they end, across both lanes; a video that arrives resets the count.
 * A StopError, the third failure in a row, or the signal stops both lanes. What one was sending then
 * stays 'sending', and goes on in its own session next time. The one a StopError came from is 'Stopped', not failed.
 * `onStart(key, { inPlaceOf })`: a lane takes a video, in place of the one that did not arrive before it in that lane.
 */
export async function runQueue(keys, d, { signal, onState = () => {}, onStart = () => {} } = {}) {
  const size = (k) => d.sizeOf?.(k) ?? 0;
  const order = [...new Set(keys)].sort((a, b) => size(b) - size(a)); // ties keep the order given
  const halt = new AbortController(); // stops both lanes
  const both = signal ? AbortSignal.any([signal, halt.signal]) : halt.signal;
  let failuresInRow = 0;
  let stop = null;
  const done = [];
  const stopBoth = (e) => { if (!stop) { stop = e; halt.abort(e); } };
  // Taken without a wait between the look and the take, so two lanes never get the same one.
  const take = (end) => (both.aborted || !order.length ? undefined : end === 'big' ? order.shift() : order.pop());
  const lane = async (end) => {
    let after = null; // the one in this lane that did not arrive just before
    for (let key = take(end); key !== undefined; key = take(end)) {
      onStart(key, { inPlaceOf: after });
      after = null;
      try {
        const result = await uploadOne(key, d, { signal: both, onState });
        done.push({ key, result });
        failuresInRow = 0;
      } catch (e) {
        if (both.aborted) return; // Stop, or the other lane stopped both: it waits to continue
        // The daily limit, a lost Google Photos tab, a sign-in: nothing is wrong with this video. It waits to
        // continue with the others, never "Did not upload" (review 0.16.0, item 2); a half-sent one goes on in its session.
        if (e instanceof StopError) { onState(key, 'Stopped'); done.push({ key, result: 'stopped' }); stopBoth(e); return; }
        onState(key, `Failed: ${e.message ?? e}`);
        done.push({ key, result: 'failed' });
        if (++failuresInRow === 3) { stopBoth(new StopError('Three videos in a row failed, so the queue stopped.')); return; }
        after = key;
      }
    }
  };
  // Both lanes have ended before this returns or throws: nothing is still being sent.
  await Promise.all([lane('big'), lane('small')]);
  if (stop) throw stop;
  signal?.throwIfAborted();
  return done;
}

async function uploadOne(key, d, { signal, onState }) {
  const before = await d.getRecord(key);
  if (before?.state === 'uploaded') { onState(key, 'Already uploaded'); return 'skipped'; }
  if (before?.state === 'uncertain') { onState(key, 'Check YouTube Studio first'); return 'uncertain'; }

  // Proves renewal works and gives every video a fresh hour. Also tied to one channel.
  onState(key, 'Preparing');
  await d.getAuth(true, signal);

  let from = null; // set when an earlier try goes on in its own session
  if (before?.state === 'sending') {
    if (before.channel !== d.channelId) throw new Error('An earlier upload was started on another channel.');
    const p = await d.probe(before, signal);
    if (p.state === 'finished') {
      await d.setRecord(key, recovered(before, p.id, d.now()));
      onState(key, 'Already on YouTube (recovered)');
      return 'recovered';
    }
    if (p.state === 'expired') {
      await d.setRecord(key, { ...before, state: 'uncertain' });
      onState(key, 'Check YouTube Studio first');
      return 'uncertain';
    }
    // Still open on YouTube. It goes on in that same session: a new one could become a second copy.
    from = p.offset ?? 0;
  }

  // Who may watch it: chosen at Move, or, when an earlier try is sent again, what that try was given.
  const privacy = before?.state === 'sending' ? chosenVis(before) : d.privacyOf(key);
  if (!VIS.includes(privacy)) throw new Error('It is not known who may watch it, so it was not sent.');
  const details = await d.getDetails(key);
  if (!details.original) throw new Error('Not Original quality in Google Photos.');
  let sessionUri;
  if (from === null) {
    signal?.throwIfAborted(); // stopped while it was being prepared: no session is started
    // Its title and description, as chosen at Move. None: the defaults. A try that goes on keeps its own.
    sessionUri = await d.startSession(details, privacy, d.metaOf?.(key) ?? null);
    await d.setRecord(key, { state: 'sending', sessionUri, size: details.size, fileName: details.fileName, channel: d.channelId, privacy, at: d.now() });
  } else {
    // The record stays as it is, so a failure from here is asked about again next time.
    if (details.size !== before.size) throw new Error('Google Photos now lists another size than when it was started, so it was not sent.');
    sessionUri = before.sessionUri;
  }
  onState(key, 'Uploading');
  const r = await d.stream({ details, key, sessionUri, from: from ?? 0, signal, onProgress: (n) => onState(key, 'Uploading', n / details.size) });
  if (r.bytes !== details.size) throw new Error('Byte count does not match.');
  await d.setRecord(key, { state: 'uploaded', id: r.video.id, sha256: r.sha256, size: r.bytes, fileName: details.fileName, channel: d.channelId, privacy, at: d.now() });
  onState(key, 'Uploaded');
  return 'uploaded';
}

/** An interrupted upload that YouTube says is complete. This app did not hash it, so the gate holds it back. */
function recovered(before, id, at) {
  const { sessionUri, ...rest } = before;
  return { ...rest, state: 'uploaded', id, sha256: null, at };
}

/**
 * What "Put them back in Choose" does with a half-sent upload, from YouTube's answer about it
 * (probeSession, or null when YouTube could not be asked):
 *   drop   YouTube holds only part of it: the record goes, so a later Move starts over.
 *   keep   YouTube has all of it: it stays, as uploaded (`record`), and the gate still holds it back.
 *   leave  anything else (expired, every byte there but not finished, not asked, another channel,
 *          not a half-sent record): nothing changes, and it still waits to continue.
 */
export function putBackPlan(record, probe, channelId, at) {
  if (record?.state !== 'sending' || !record.sessionUri || !(record.size > 0)) return { do: 'leave' };
  if (!channelId || record.channel !== channelId) return { do: 'leave' };
  if (probe?.state === 'finished' && probe.id) return { do: 'keep', record: recovered(record, probe.id, at) };
  if (probe?.state === 'incomplete' && Number.isInteger(probe.offset) && probe.offset >= 0 && probe.offset < record.size) return { do: 'drop' };
  return { do: 'leave' };
}
