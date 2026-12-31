// Checks the Firefox build (dist-firefox/): its manifest, and that a real Firefox installs and starts it.
// `npm run test:firefox` first runs Mozilla's addons-linter (`web-ext lint`, the validator addons.mozilla.org uses).
//
// What it can't do: click through the popup. Playwright's Firefox can't open moz-extension:// pages in a tab, so
// the popup flow itself is covered by tests/extension.test.mjs in Chromium (same popup code; the only Firefox
// difference is the hidden Side panel button, which hides itself when chrome.sidePanel is missing).
//
// Needs Playwright's Firefox, which is not installed by default here:
//   PLAYWRIGHT_DIR=<dir with node_modules/playwright> PLAYWRIGHT_BROWSERS_PATH=<browsers dir> npm run test:firefox
// (install with: npm i playwright in <dir>, then PLAYWRIGHT_BROWSERS_PATH=<browsers dir> npx playwright install firefox).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { firefox } = require(require.resolve('playwright', { paths: [process.env.PLAYWRIGHT_DIR ?? process.cwd()] }));
const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failures.push(msg);
};

const dir = join(root, 'dist-firefox');
const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const shipped = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const gecko = m.browser_specific_settings?.gecko ?? {};
check(m.version === shipped.version && m.name === shipped.name, `same name and version as the Chrome build (${m.version})`);
check(!m.side_panel && !m.permissions.includes('sidePanel'), 'no side panel (Firefox has no side panel API)');
check(m.permissions.join() === 'scripting,activeTab', 'permissions are only scripting and activeTab');
check(!m.host_permissions, 'no host permissions');
check(gecko.id === 'seo-checklist@seoguru.anupammondal.in', 'add-on id set');
check(gecko.data_collection_permissions?.required?.join() === 'none', 'declares no data collection');
check(/typeof chrome\.sidePanel\?\.open/.test(readFileSync(join(dir, 'popup.js'), 'utf8')), 'Side panel button is hidden where chrome.sidePanel is missing');

// Install it in a real Firefox as a temporary add-on, over the remote debugging protocol (as `web-ext run` does).
const scratch = mkdtempSync(join(tmpdir(), 'seo-checklist-ff-'));
const port = 6000 + Math.floor(Math.random() * 2000);
const context = await firefox.launchPersistentContext(join(scratch, 'profile'), {
  headless: true,
  args: ['-start-debugger-server', String(port)],
  firefoxUserPrefs: { 'devtools.debugger.remote-enabled': true, 'devtools.chrome.enabled': true, 'devtools.debugger.prompt-connection': false },
});
let remote;
try {
  const { connectWithMaxRetries } = await import(new URL('../node_modules/web-ext/lib/firefox/remote.js', import.meta.url).href);
  remote = await connectWithMaxRetries({ port, maxRetries: 20, retryInterval: 500 });
  const res = await remote.installTemporaryAddon(dir);
  check(res?.addon?.id === gecko.id, 'a real Firefox installed the add-on');
  const { addons } = await remote.client.request('listAddons');
  const a = addons.find((x) => x.id === gecko.id);
  check(/^moz-extension:\/\/[0-9a-f-]+\/manifest\.json$/.test(a?.manifestURL ?? ''), 'add-on is running (has a moz-extension:// address)');
  check(a?.name === shipped.name, `listed as "${a?.name}"`);
} catch (e) {
  check(false, `install in Firefox: ${e?.message ?? e}`);
} finally {
  remote?.disconnect();
  await context.close();
  rmSync(scratch, { recursive: true, force: true });
}

console.log(failures.length ? `\n${failures.length} failed` : '\nAll Firefox checks passed');
process.exit(failures.length ? 1 : 0);
