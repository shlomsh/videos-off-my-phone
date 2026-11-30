// Before going on with an interrupted upload, the app asks YouTube's resumable session what it holds
// (lib/transfer.js probeSession). Its answer decides: go on from a byte, take it as finished, or leave it.
import { test, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { probeSession } from '../../extension/lib/transfer.js';

const server = setupServer();
beforeAll(() => { server.listen({ onUnhandledRequest: 'error' }); });
afterEach(() => { server.resetHandlers(); });
afterAll(() => { server.close(); });

const SESSION = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=S1';
/** YouTube's session answers every question with `status`, `headers` and `body`; `asked` keeps what it was asked. */
function session(status, headers = {}, body = null) {
  const asked = [];
  server.use(http.put('https://www.googleapis.com/upload/youtube/v3/videos', ({ request }) => {
    asked.push({ upload: new URL(request.url).searchParams.get('upload_id'), range: request.headers.get('content-range'), auth: request.headers.get('authorization'), no308: request.headers.get('x-guploader-no-308') });
    return new HttpResponse(body, { status, headers });
  }));
  return asked;
}

for (const [what, status, headers, body, answer] of [
  ['holds nothing yet', 308, {}, null, { state: 'incomplete', offset: 0 }],
  ['holds the first 20 bytes', 308, { range: 'bytes=0-19' }, null, { state: 'incomplete', offset: 20 }],
  ['holds every byte, said through the 308 override', 200, { 'x-http-status-code-override': '308', range: 'bytes=0-49' }, null, { state: 'incomplete', offset: 50 }],
  ['has finished the video', 200, { 'content-type': 'application/json' }, '{"id":"v"}', { state: 'finished', id: 'v' }],
  ['has finished the video, said as created', 201, { 'content-type': 'application/json' }, '{"id":"v"}', { state: 'finished', id: 'v' }],
  ['has finished but gives no id', 200, { 'content-type': 'application/json' }, '{}', { state: 'expired' }],
  ['no longer knows the session', 404, {}, null, { state: 'expired' }],
  ['says the session is gone', 410, {}, null, { state: 'expired' }],
]) {
  test(`an interrupted upload whose session ${what}`, async () => {
    session(status, headers, body);
    expect(await probeSession({ sessionUri: SESSION, size: 50, token: 't' })).toStrictEqual(answer);
  });
}

test('the question sends no bytes: it asks about the whole file, in that session, signed in', async () => {
  const asked = session(308);
  await probeSession({ sessionUri: SESSION, size: 50, token: 't' });
  expect(asked).toStrictEqual([{ upload: 'S1', range: 'bytes */50', auth: 'Bearer t', no308: 'yes' }]);
});

for (const [status, message] of [
  [500, 'YouTube answered HTTP 500 about the earlier upload.'],
  [401, 'YouTube answered HTTP 401 about the earlier upload.'],
  [403, 'YouTube answered HTTP 403 about the earlier upload.'],
]) {
  test(`an answer of HTTP ${status} is no answer: it throws, so nothing is sent and the record waits`, async () => {
    session(status);
    await expect(probeSession({ sessionUri: SESSION, size: 50, token: 't' })).rejects.toThrow(message);
  });
}
