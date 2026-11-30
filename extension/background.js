import { mediaKeyFromUrl } from './lib/photos.js';
import { forgetStale } from './lib/records.js';

// Opens the app. From a single video's page, that video comes first.
chrome.action.onClicked.addListener(async (tab) => {
  const key = mediaKeyFromUrl(tab.url ?? '');
  const q = new URLSearchParams();
  if (key) q.set('key', key);
  if (tab.url?.startsWith('https://photos.google.com/')) q.set('tab', String(tab.id));
  await chrome.tabs.create({ url: chrome.runtime.getURL(`app.html?${q}`) });
});

// The 30-day rule: YouTube details not read again for 30 days are forgotten, once a day and at each
// Chrome start, also when the app is never opened (records.js forgetStale). Alarms may not survive a
// restart, so the daily one is set again at each start.
const DAILY = 'forget-stale';
const forget = () => forgetStale().catch(() => {}); // tried again the next time
const daily = () => chrome.alarms.create(DAILY, { delayInMinutes: 1, periodInMinutes: 24 * 60 });
chrome.runtime.onInstalled.addListener(() => { daily(); forget(); });
chrome.runtime.onStartup.addListener(() => { daily(); forget(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === DAILY) forget(); });
