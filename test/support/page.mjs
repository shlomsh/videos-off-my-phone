// Opens app.html as Chrome opens it: its markup, a chrome for this profile, Google Photos and YouTube behind MSW.
// Import a scene that calls openPage() before importing extension/app.js, so the page starts on that scene.
import fs from 'node:fs';
import path from 'node:path';
import { setupServer } from 'msw/node';
import { installPageChrome, photosTab } from './chrome-page.mjs';
import { photosSite } from './photos-site.mjs';
import { youtubeApi } from './youtube-api.mjs';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '../../extension/app.html'), 'utf8');
export const CLIENT_ID = '1052847843495-4brootbotbqepuhf2cjmnio4nra3ime3.apps.googleusercontent.com';

/**
 * videos: what Google Photos has (photos-site.mjs). stored: chrome.storage.local as this Chrome left it.
 * signedIn: the YouTube sign-in is still in this Chrome's session, so the page starts on the channel.
 */
export function openPage({ videos = [], stored = {}, signedIn = true, photosOpen = true } = {}) {
  document.documentElement.innerHTML = HTML.slice(HTML.indexOf('<head>'), HTML.lastIndexOf('</html>')).replace(/<script[^>]*><\/script>/g, '');
  const site = photosSite(videos);
  const yt = youtubeApi();
  const server = setupServer(...site.handlers, ...yt.handlers);
  server.listen({ onUnhandledRequest: 'error' });
  const local = structuredClone(stored);
  if (signedIn) Object.assign(local, { channel: yt.channel, channelAt: new Date().toISOString() });
  const chrome = installPageChrome({ tabs: photosOpen ? [photosTab()] : [], local });
  if (signedIn) chrome.storage.session.data.token = { value: 'tok', expires: Date.now() + 3_600_000, clientId: CLIENT_ID, channel: yt.channel };
  return { site, yt, chrome, server };
}
