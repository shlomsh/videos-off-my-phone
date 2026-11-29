// Runs before every jsdom test file: the platform parts jsdom lacks and the page uses.
import { locks } from 'node:worker_threads';
import 'css.escape'; // CSS.escape, the reference implementation of the CSSOM spec
import { installDialog } from './dialog.mjs';

installDialog(window);
// Forced: jsdom's navigator has no Web Locks; this is Node's own LockManager, the real one
Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
// oxlint-disable-next-line landmines/no-test-doubles -- Forced: jsdom has no layout, so nothing scrolls; its scrollTo only prints "Not implemented"
window.scrollTo = () => {};
