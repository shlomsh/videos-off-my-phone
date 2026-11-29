// The one stand-in for Chrome's extension APIs. Node and jsdom have no chrome.*, so nothing real can run here.
// Each area keeps Chrome's own rules: values go through structured clone (as Chrome serialises them),
// get(null) is everything, get(key | keys | defaults) only those, remove takes a key or a list.

/** A chrome.storage area kept in `data`, a plain object a test may seed and read. */
export function storageArea(data = {}) {
  const copy = (k) => structuredClone(data[k]);
  const has = (k) => Object.hasOwn(data, k);
  const pick = (keys) => {
    if (keys === null || keys === undefined) return Object.fromEntries(Object.keys(data).map((k) => [k, copy(k)]));
    if (typeof keys === 'string') keys = [keys];
    if (Array.isArray(keys)) return Object.fromEntries(keys.filter(has).map((k) => [k, copy(k)]));
    return Object.fromEntries(Object.entries(keys).map(([k, d]) => [k, has(k) ? copy(k) : d]));
  };
  return {
    data,
    get: async (keys) => pick(keys),
    set: async (items) => { for (const [k, v] of Object.entries(items)) data[k] = structuredClone(v); },
    remove: async (keys) => { for (const k of [keys].flat()) delete data[k]; },
    clear: async () => { for (const k of Object.keys(data)) delete data[k]; },
  };
}

/**
 * Google's sign-in as chrome.identity.launchWebAuthFlow sees it: a window the person approves once,
 * after which a silent renewal answers without one. `google` holds what the test sets: the channel signed in,
 * whether the person has approved, and every flow that was asked for.
 */
export function identity(google) {
  return {
    getRedirectURL: () => 'https://x.chromiumapp.org/',
    launchWebAuthFlow: async ({ url, interactive }) => {
      const hold = google.hold;
      if (hold && (!hold.silentOnly || !interactive)) { google.hold = null; hold.started(); await hold.released; }
      const u = new URL(url);
      google.flows.push({ interactive, prompt: u.searchParams.get('prompt') });
      if (!interactive && !google.consented) throw new Error('The user did not approve access.');
      if (interactive) google.consented = true;
      const h = new URLSearchParams({ state: u.searchParams.get('state'), access_token: google.token ?? 'tok', expires_in: '3600', scope: u.searchParams.get('scope') });
      return `https://x.chromiumapp.org/#${h}`;
    },
  };
}

/**
 * Holds the next sign-in flow (only a silent one with silentOnly) until release().
 * `started` resolves once that flow has begun, so a test can act while Google is still answering.
 */
export function holdNextFlow(google, { silentOnly = false } = {}) {
  const started = Promise.withResolvers(); const released = Promise.withResolvers();
  google.hold = { silentOnly, started: started.resolve, released: released.promise };
  return { started: started.promise, release: released.resolve };
}

/** Puts a fresh chrome on globalThis and returns it; `local` is chrome.storage.local's data. Call again for a new profile. */
export function installChrome({ local = {}, ...parts } = {}) {
  const chrome = { storage: { local: storageArea(local), session: storageArea() }, ...parts };
  globalThis.chrome = chrome;
  return chrome;
}
