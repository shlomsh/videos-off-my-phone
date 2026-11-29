// Signing in to YouTube: the real lib/youtube.js, Chrome's sign-in window from test/support/chrome.mjs,
// and Google's servers through MSW.
import { test, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { installChrome, identity, holdNextFlow } from '../support/chrome.mjs';
import * as firstPage from '../../extension/lib/youtube.js';

const google = { flows: [], signedIn: 'UC1', consented: false, hold: null, revoke: 200, revoked: [] };
const server = setupServer(
  http.get('https://www.googleapis.com/youtube/v3/channels', () => HttpResponse.json({ items: [{ id: google.signedIn, snippet: { title: `Name ${google.signedIn}` } }] })),
  http.post('https://oauth2.googleapis.com/revoke', async ({ request }) => {
    google.revoked.push({ method: request.method, body: await request.text(), type: request.headers.get('content-type') });
    return google.revoke === 'down' ? HttpResponse.error() : new HttpResponse(null, { status: google.revoke });
  }),
);
beforeAll(() => { server.listen({ onUnhandledRequest: 'error' }); });
afterEach(() => { server.resetHandlers(); });
afterAll(() => { server.close(); });

let chrome;
/** A new browser profile: nothing stored, nothing approved yet. */
const reset = ({ local = {}, ...o } = {}) => {
  Object.assign(google, { flows: [], signedIn: 'UC1', consented: false, hold: null, revoke: 200, revoked: [] }, o);
  chrome = installChrome({ local: structuredClone(local), identity: identity(google) });
};
const local = (k) => chrome.storage.local.data[k];
const session = (k) => chrome.storage.session.data[k];
/** The page is opened again: the module starts over, Chrome's storage stays. */
const fresh = async () => { vi.resetModules(); return import('../../extension/lib/youtube.js'); };
const noProblem = () => expect.unreachable('not a problem');

test('first visit asks nothing by itself', async () => {
  reset();
  expect(await firstPage.restore('client', noProblem)).toBe(null);
  expect(google.flows.length).toBe(0);
});

test('a new page signs in again without a window', async () => {
  reset();
  await (await fresh()).signIn('client');
  expect(google.flows[0].prompt).toBe('select_account'); // consent is not forced every time
  expect(local('channel')).toStrictEqual({ id: 'UC1', title: 'Name UC1' });
  expect(JSON.stringify(chrome.storage.local.data), 'no token is stored').not.toMatch(/tok/);
  await chrome.storage.session.clear(); // Chrome was restarted
  const yt = await fresh();
  expect(await yt.restore('client')).toStrictEqual({ id: 'UC1', title: 'Name UC1' });
  expect(google.flows.map((f) => f.interactive)).toStrictEqual([true, false]);
  expect(await yt.getToken('client')).toBe('tok');
  expect(google.flows.length).toBe(2);
});

test('a reopened page uses the sign-in in memory, without asking Google', async () => {
  reset();
  await (await fresh()).signIn('client');
  const yt = await fresh();
  expect((await yt.restore('client')).id).toBe('UC1');
  expect(await yt.getToken('client')).toBe('tok');
  expect(google.flows.length).toBe(1);
  expect(JSON.stringify(chrome.storage.local.data), 'nothing secret on disk').not.toMatch(/tok/);
});

// Not for another client, another channel, or when about to expire.
for (const [why, change] of [['another client', { clientId: 'other' }], ['another channel', { channel: { id: 'UC9' } }], ['about to expire', { expires: Date.now() + 60_000 }]]) {
  test(`a remembered sign-in for ${why} asks Google again`, async () => {
    reset();
    await (await fresh()).signIn('client');
    await chrome.storage.session.set({ token: { ...session('token'), ...change } });
    await (await fresh()).restore('client');
    expect(google.flows.length).toBe(2);
  });
}

test('a sign-in by the user wins over a slow restore', async () => {
  reset({ local: { channel: { id: 'UC1', title: 'a' } }, consented: true });
  const flow = holdNextFlow(google, { silentOnly: true });
  const yt = await fresh();
  const slow = yt.restore('client', noProblem);
  await flow.started;
  google.signedIn = 'UC2';
  expect((await yt.signIn('client')).id).toBe('UC2');
  google.signedIn = 'UC1';
  flow.release();
  expect(await slow).toBe(null);
  expect(session('token').channel.id).toBe('UC2');
});

test('does not restore into a different channel', async () => {
  reset({ local: { channel: { id: 'UC1', title: 'a' } }, consented: true, signedIn: 'UC2' });
  expect(await (await fresh()).restore('client')).toBe(null);
});

test('does not restore without consent, and says why', async () => {
  reset({ local: { channel: { id: 'UC1', title: 'a' } } });
  const why = [];
  expect(await (await fresh()).restore('client', (e) => { why.push(e.message); })).toBe(null);
  expect(why).toStrictEqual(['The user did not approve access.']);
});

test('can switch channel, but not while a queue needs the same one', async () => {
  reset();
  const yt = await fresh();
  await yt.signIn('client');
  google.signedIn = 'UC2';
  await expect(yt.signIn('client', { keepChannel: true })).rejects.toThrow(/different YouTube channel/);
  expect(local('channel').id).toBe('UC1');
  expect((await yt.signIn('client')).id).toBe('UC2');
  expect(local('channel').id).toBe('UC2');
});

test('sign out forgets the token and the channel, and keeps the records', async () => {
  reset();
  const yt = await fresh();
  await yt.signIn('client');
  await chrome.storage.local.set({ 'upload:K': { state: 'uploaded', id: 'y' } });
  await yt.signOut();
  expect(session('token')).toBe(undefined);
  expect(local('channel')).toBe(undefined);
  expect(local('upload:K')).toStrictEqual({ state: 'uploaded', id: 'y' });
  const n = google.flows.length;
  // Nothing signs in again by itself: not this page, not a new one.
  await expect(yt.getToken('client')).rejects.toThrow(/Not signed in/);
  await expect(yt.getToken('client', true)).rejects.toThrow(/Not signed in/);
  expect(await (await fresh()).restore('client', noProblem)).toBe(null);
  expect(google.flows.length, 'Google was not asked').toBe(n);
  expect((await yt.signIn('client')).id, 'the user can sign in again').toBe('UC1');
});

test('a sign-in that was under way when signing out counts for nothing', async () => {
  reset({ local: { channel: { id: 'UC1', title: 'a' } }, consented: true });
  const flow = holdNextFlow(google);
  const yt = await fresh();
  const slow = yt.restore('client');
  await flow.started;
  await yt.signOut();
  flow.release();
  expect(await slow).toBe(null);
  expect(local('channel')).toBe(undefined);
  expect(session('token')).toBe(undefined);
});

test('remove access asks Google with the token in hand, and forgets nothing by itself', async () => {
  reset();
  const yt = await fresh();
  await yt.signIn('client');
  await yt.revoke('client');
  expect(google.flows.length, 'the token in hand is used').toBe(1);
  expect(google.revoked).toStrictEqual([{ method: 'POST', body: 'token=tok', type: 'application/x-www-form-urlencoded' }]);
  expect(local('channel').id).toBe('UC1');
});

test('remove access that Google refuses is renewed once, sent again, and reported', async () => {
  reset();
  const yt = await fresh();
  await yt.signIn('client');
  google.revoke = 400; // an expired token cannot remove anything
  await expect(yt.revoke('client')).rejects.toThrow(/did not remove the access \(HTTP 400\)/);
  expect(google.revoked.length).toBe(2);
  expect(google.flows.length, 'renewed once').toBe(2);
  google.revoke = 503;
  await expect(yt.revoke('client')).rejects.toThrow(/HTTP 503/);
  google.revoke = 'down';
  await expect(yt.revoke('client')).rejects.toThrow(/Google did not answer/);
  await yt.signOut();
  await expect(yt.revoke('client')).rejects.toThrow(/Not signed in/);
});

// v56: two uploads at a time both ask for a fresh hour when each video starts.
test('two renewals asked for at once are one: one silent sign-in, one token', async () => {
  reset();
  const yt = await fresh();
  await yt.signIn('client');
  const flow = holdNextFlow(google);
  const both = Promise.all([yt.getToken('client', true), yt.getToken('client', true)]);
  await flow.started;
  flow.release();
  expect(await both).toStrictEqual(['tok', 'tok']);
  expect(google.flows.length, 'Google was asked once').toBe(2);
  expect(google.flows[1].interactive, 'no window').toBe(false);
  // Once it is over, the next forced renewal asks again.
  await yt.getToken('client', true);
  expect(google.flows.length).toBe(3);
  // A failed renewal fails for both, and the next one is tried anew.
  google.consented = false;
  await expect(Promise.all([yt.getToken('client', true), yt.getToken('client', true)])).rejects.toThrow(/did not approve/);
  expect(google.flows.length).toBe(4);
  google.consented = true;
  expect(await yt.getToken('client', true)).toBe('tok');
});
