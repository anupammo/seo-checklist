// Background service worker: runs "Connect to SEO Guru" so the sign-in survives the toolbar popup closing
// (the popup closes as soon as the sign-in window takes focus). The popup sends { type: 'connect' } and
// follows chrome.storage changes, so it updates even if it was closed and opened again.
import { AccountError, connect } from './account';

chrome.runtime.onMessage.addListener((msg: { type?: string }, sender, reply) => {
  if (msg?.type !== 'connect' || sender.id !== chrome.runtime.id) return false;
  connect().then(
    (a) => reply({ ok: true, email: a.email }),
    (e) => reply({ ok: false, error: e instanceof AccountError ? e.message : 'Connecting didn’t finish. Try again.' }),
  );
  return true; // answer asynchronously
});
