// jsdom has HTMLDialogElement but no showModal() or close() (jsdom issue 3294). These follow the HTML spec's steps
// for the parts the app uses: showModal, close(returnValue), the close event as a task, form method="dialog"
// submission, and Esc (a cancelable cancel event, then close, unless the keydown was prevented).
const open = [];

export function installDialog(win) {
  const P = win.HTMLDialogElement.prototype;
  if (P.showModal) return;
  const close = function close(value) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    if (value !== undefined) this.returnValue = String(value);
    open.splice(open.indexOf(this), 1);
    // The spec queues the close event as an element task, so it comes after the current one.
    win.setTimeout(() => this.dispatchEvent(new win.Event('close')));
  };
  Object.defineProperty(P, 'returnValue', {
    configurable: true,
    get() { return this._returnValue ?? ''; },
    set(v) { this._returnValue = String(v); },
  });
  P.showModal = function showModal() {
    if (this.hasAttribute('open')) throw new win.DOMException('The dialog is already open.', 'InvalidStateError');
    if (!this.isConnected) throw new win.DOMException('The dialog is not in a document.', 'InvalidStateError');
    this.setAttribute('open', '');
    open.push(this);
  };
  P.close = close;
  const doc = win.document;
  doc.addEventListener('submit', (e) => {
    const form = e.target;
    if (form.getAttribute('method')?.toLowerCase() !== 'dialog') return;
    e.preventDefault();
    form.closest('dialog')?.close(e.submitter?.value ?? undefined);
  });
  doc.addEventListener('keydown', (e) => {
    const top = open.at(-1);
    if (e.key !== 'Escape' || e.defaultPrevented || !top) return;
    const cancel = new win.Event('cancel', { cancelable: true });
    if (top.dispatchEvent(cancel)) top.close();
  });
}
