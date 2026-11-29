// Waits for the page itself: `read` is checked again on every DOM change, and the first truthy value is returned.
// No deadline of its own; the test's timeout is the only bound.
export function until(read, root = document) {
  return new Promise((resolve) => {
    const first = read();
    if (first) return resolve(first);
    const watch = new MutationObserver(() => {
      const v = read();
      if (v) { watch.disconnect(); resolve(v); }
    });
    watch.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
  });
}

/** The dialog that is open now, once there is one. */
export const openDialog = () => until(() => document.querySelector('dialog[open]'));
/** Resolves when this dialog has closed and left the page. */
export const gone = (d) => until(() => !d.isConnected && d);
/** The button whose visible words are exactly `text`, inside `root`. */
export const byText = (root, text, sel = 'button') => [...root.querySelectorAll(sel)].find((b) => b.textContent.trim() === text);
export const press = (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
/** The page draws in a microtask that a press queues (app.js render). This one is queued after it, so it runs once that draw is done. */
export const painted = () => new Promise((r) => { queueMicrotask(r); });
