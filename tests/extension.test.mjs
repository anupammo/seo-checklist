// End-to-end test of the built extension (dist/) in a real Chromium.
// Starts its own local site, loads dist/ as an unpacked extension, clicks "Check this page" in the popup and
// checks: the score matches the check engine run on the same page, page text is shown as text (never HTML),
// JavaScript-rendered content is what gets checked, the popup logs no errors, and "Full report" opens the
// right SEO Guru URL. Exits non-zero on any failure.
//
// Tab access: a popup opened by the toolbar button gets activeTab on that user gesture. A test can't click
// the toolbar, so the test loads a scratch copy of dist/ whose manifest also has host permission for
// http://127.0.0.1/* (the real manifest is not changed), opens popup.html as a tab, then brings the test
// page tab to the front so chrome.tabs.query({active, currentWindow}) returns it, as it would for the popup.
//
// Also tested: "Show on page" outlines and labels on the checked page (and their removal), the "Show on page"
// scroll links, the side-panel layout (popup.html?panel=1 in a tab, then the real side panel opened by the
// "Open in side panel" button and driven over the DevTools protocol), the real toolbar popup keeping its 380px
// layout (chrome.action.openPopup), the message shown when the extension has no access to a tab (a second copy
// of the extension exactly as shipped, without the test host permission), and that the shipped manifest gives
// no install warnings. Not automatable: clicking the toolbar icon itself, so the activeTab grant a real click
// gives is not exercised; the test copy's host permission stands in for it.
//
// Optional env: SCREENSHOT=<png path> saves the popup with results (2x). HL_SCREENSHOT=<png path> saves the
// test page with highlights on (2x). DUMP_DIR=<dir> saves what the
// extension collected for each page (url, html, signals) as JSON, for parity runs against the app.
import { createServer } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = await import(pathToFileURL(require.resolve('playwright', { paths: ['/usr/lib/node_modules', '/usr/local/lib/node_modules'] })).href));
}

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failures.push(msg);
};

// ---- Test site ----
const PAGE_A = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Handmade &lt;b&gt;x&lt;/b&gt; mugs and cups</title>
</head>
<body>
<h1>Handmade mugs</h1>
<p>We make stoneware mugs by hand in a small studio. Every mug is thrown on the wheel, trimmed, glazed and fired twice.</p>
<p>Each one holds about 350 ml and is safe in the dishwasher and microwave. Pick a glaze below.</p>
<p><a href="/cart"><svg width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="8"></circle></svg></a></p>
<div class="spacer" style="height: 900px"></div>
<img src="/mug.png" width="300" height="200">
<h2>Glazes</h2>
<p>Blue, white and speckled oat. <a href="/about">About the studio</a>.</p>
<h4>Caring for your mug</h4>
<p>Hand wash the speckled glaze to keep its shine.</p>
</body>
</html>`;

const PAGE_B = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="/app.js" defer></script>
</head>
<body><div id="root"></div></body>
</html>`;

const APP_JS = `document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    document.title = 'Rendered by JavaScript title here';
    const m = document.createElement('meta'); m.name = 'description';
    m.content = 'This description was added by JavaScript after the page loaded, to prove the rendered page is checked.';
    document.head.append(m);
    document.getElementById('root').innerHTML = '<h1>JS rendered heading</h1>' +
      '<p>This paragraph only exists after the script runs. A raw HTML fetch would not see it at all.</p>' +
      '<p>Second paragraph with some more words so the page has real content to check.</p>';
  }, 50);
});`;

// A 1×1 oat-coloured PNG, stretched to the img's 300×200.
const MUG_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4dnwDAATEAk4PblhYAAAAAElFTkSuQmCC', 'base64');
const ROBOTS = 'User-agent: *\nAllow: /\nSitemap: http://127.0.0.1/sitemap.xml\n';
const SITEMAP = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>http://127.0.0.1/</loc></url></urlset>';

const server = createServer((req, res) => {
  const send = (code, type, body) => { res.writeHead(code, { 'content-type': type }); res.end(body); };
  const path = req.url.split('?')[0];
  if (path === '/') return send(200, 'text/html; charset=utf-8', PAGE_A);
  if (path === '/js.html') return send(200, 'text/html; charset=utf-8', PAGE_B);
  if (path === '/app.js') return send(200, 'text/javascript', APP_JS);
  if (path === '/robots.txt') return send(200, 'text/plain', ROBOTS);
  if (path === '/sitemap.xml') return send(200, 'application/xml', SITEMAP);
  if (path === '/mug.png') return send(200, 'image/png', MUG_PNG);
  return send(404, 'text/html', '<!DOCTYPE html><title>Not found</title>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---- Reference engine: the same engine/ the popup bundles (a byte-for-byte copy of the app's src/lib) ----
const scratch = mkdtempSync(join(tmpdir(), 'seo-checklist-test-'));
// Bundled next to node_modules so its packages (cheerio) resolve from the project.
const engineFile = join(root, 'node_modules/.cache/seo-checklist-test/engine.mjs');
await build({
  entryPoints: [join(root, 'engine/lib/checks/index.ts')],
  bundle: true, format: 'esm', platform: 'node', packages: 'external', outfile: engineFile,
  alias: { '@/lib': join(root, 'engine/lib') }, logLevel: 'silent',
});
const { runChecks } = await import(pathToFileURL(engineFile).href);

// ---- Test copy of the extension with host permission for the local site ----
const extDir = join(scratch, 'ext');
cpSync(join(root, 'dist'), extDir, { recursive: true });
const manifest = JSON.parse(readFileSync(join(extDir, 'manifest.json'), 'utf8'));
manifest.host_permissions = ['http://127.0.0.1/*'];
writeFileSync(join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
const realExt = realpathSync(extDir);
// A second copy exactly as shipped (no host permission), to see what happens on a tab it has no access to.
const plainDir = join(scratch, 'ext-plain');
cpSync(join(root, 'dist'), plainDir, { recursive: true });
const plainExt = realpathSync(plainDir);
const context = await chromium.launchPersistentContext(join(scratch, 'profile'), {
  channel: 'chromium', // full Chromium in new headless mode; the headless shell can't load extensions
  headless: true,
  args: [`--disable-extensions-except=${realExt},${plainExt}`, `--load-extension=${realExt},${plainExt}`],
  viewport: { width: 380, height: 600 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
});
// The extension id, read from chrome://extensions.
const extPage = await context.newPage();
await extPage.goto('chrome://extensions');
const extIds = await extPage.evaluate((paths) => new Promise((done) =>
  chrome.developerPrivate.getExtensionsInfo((list) => done(paths.map((p) => list.find((x) => x.path === p)?.id)))), [realExt, plainExt]);
await extPage.close();
const [extId, plainId] = extIds;
if (!extId || !plainId) throw new Error('extension did not load');

// Don't need SEO Guru to answer; we only check which URL "Full report" opens.
await context.route('https://seoguru.anupammondal.in/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));

// The real side panel and toolbar popup aren't Playwright pages, but they are DevTools targets: find the popup.html
// page target nothing is attached to yet and talk to it over the protocol (Runtime.evaluate with userGesture = a click).
async function attachExtensionView(fromPage, id) {
  const cdp = await context.newCDPSession(fromPage);
  const { targetInfos } = await cdp.send('Target.getTargets');
  const t = targetInfos.find((x) => x.type === 'page' && !x.attached && x.url === `chrome-extension://${id}/popup.html`);
  if (!t) return null;
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: false });
  let next = 1;
  const waiting = new Map();
  cdp.on('Target.receivedMessageFromTarget', (e) => {
    if (e.sessionId !== sessionId) return;
    const msg = JSON.parse(e.message);
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  });
  const evalIn = async (expression) => {
    const id = next++;
    const reply = new Promise((done) => waiting.set(id, done));
    const message = JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true, userGesture: true } });
    await cdp.send('Target.sendMessageToTarget', { sessionId, message });
    const r = await reply;
    if (r.error || r.result?.exceptionDetails) throw new Error(JSON.stringify(r.error || r.result.exceptionDetails));
    return r.result.result.value;
  };
  return {
    eval: evalIn,
    async waitFor(expression, timeout = 15000) {
      for (const end = Date.now() + timeout; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
        const v = await evalIn(expression);
        if (v) return v;
      }
      throw new Error(`side panel: timed out waiting for ${expression}`);
    },
  };
}

async function runPopupOn(pageUrl, { screenshot } = {}) {
  const target = await context.newPage();
  await target.goto(pageUrl, { waitUntil: 'load' });
  await target.waitForTimeout(300); // let page B's script render
  const popup = await context.newPage();
  const errors = [];
  popup.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  popup.on('pageerror', (e) => errors.push(String(e)));
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await target.bringToFront(); // the page to check is the active tab, as when the toolbar popup opens
  await popup.click('#analyze');
  await popup.waitForSelector('#results:not([hidden])', { timeout: 15000 });
  const result = await popup.evaluate(() => ({
    score: Number(document.getElementById('score').textContent),
    grade: document.getElementById('grade').textContent,
    counts: document.getElementById('counts').textContent,
    page: document.getElementById('page').textContent,
    cats: [...document.querySelectorAll('#list details.cat')].length,
    items: [...document.querySelectorAll('#list li')].length,
    listText: document.getElementById('list').textContent,
    injectedB: document.querySelectorAll('#list b, #results b').length,
    codes: [...document.querySelectorAll('#list pre.code')].map((p) => p.textContent),
    copyButtons: [...document.querySelectorAll('#list button')].filter((b) => b.textContent === 'Copy fix').length,
  }));
  // What the extension's collector read, for the reference engine run.
  const collected = await target.evaluate(async () => {
    const r = async (p) => { try { const x = await fetch(location.origin + p); return { status: x.status, type: x.headers.get('content-type') ?? '', body: await x.text() }; } catch { return null; } };
    const [robots, sitemap, llms] = await Promise.all([r('/robots.txt'), r('/sitemap.xml'), r('/llms.txt')]);
    const doctype = document.doctype ? `<!DOCTYPE ${document.doctype.name}>` : '';
    return {
      url: location.href,
      html: doctype + document.documentElement.outerHTML,
      signals: {
        rendered: true, // as src/collect.ts
        robotsTxt: robots && robots.status === 200 ? robots.body : null,
        sitemapFound: !!sitemap && sitemap.status === 200 && /<(urlset|sitemapindex)[\s>]/i.test(sitemap.body),
        llmsTxtFound: !!llms && llms.status === 200 && !/html/i.test(llms.type) && !/^\s*</.test(llms.body) && llms.body.trim().length > 0,
      },
    };
  });
  if (screenshot) {
    await popup.bringToFront();
    mkdirSync(dirname(screenshot), { recursive: true });
    await popup.screenshot({ path: screenshot, clip: { x: 0, y: 0, width: 380, height: 600 } });
  }
  return { target, popup, errors, result, collected };
}

let exitCode = 0;
try {
  // Page A: static page with problems.
  const a = await runPopupOn(`${base}/`, { screenshot: process.env.SCREENSHOT });
  const refA = runChecks(a.collected.url, a.collected.html, a.collected.signals);
  console.log(`page A: extension ${a.result.score} · engine on collected DOM ${refA.overallScore} · ${a.result.counts}`);
  check(a.result.score === refA.overallScore, `page A score matches the engine (${a.result.score} vs ${refA.overallScore})`);
  check(a.result.items === refA.checks.length, `page A shows every check (${a.result.items} of ${refA.checks.length})`);
  const st = (id) => refA.checks.find((c) => c.id === id)?.status;
  console.log(`  meta description: ${st('meta-description')}, image alt: ${st('images-alt')}, canonical: ${st('canonical')}, ai-crawlers: ${st('ai-crawlers')}, sitemap: ${st('sitemap')}`);
  check(!a.result.listText.includes('built by JavaScript'), 'no raw-HTML hint about JavaScript in the extension (pages are read after scripts run)');
  check(a.collected.signals.robotsTxt?.includes('User-agent') && a.collected.signals.sitemapFound && !a.collected.signals.llmsTxtFound, 'page A site files read (robots.txt yes, sitemap yes, llms.txt no)');
  check(a.result.injectedB === 0, 'page title "<b>x</b>" is not parsed as HTML in the popup');
  check(a.result.listText.includes('Handmade <b>x</b> mugs'), 'page title text "<b>x</b>" is shown literally as text');
  check(a.result.codes.some((t) => t.includes('<meta name="description"')), 'page A: missing description gets copy-paste fix code');
  check(a.result.copyButtons === a.result.codes.length && a.result.codes.length > 0, `page A: a Copy fix button for each code block (${a.result.copyButtons})`);
  check(a.result.page === `${base}/`, `popup shows the checked URL (${a.result.page})`);
  check(a.errors.length === 0, `no console errors in the popup${a.errors.length ? ': ' + a.errors.join(' | ') : ''}`);

  const [opened] = await Promise.all([context.waitForEvent('page'), a.popup.click('#full')]);
  await opened.waitForLoadState('domcontentloaded').catch(() => {});
  const want = `https://seoguru.anupammondal.in/?url=${encodeURIComponent(`${base}/`)}&utm_source=seo-checklist&utm_medium=extension`;
  check(opened.url() === want, `"Full report" opens ${opened.url()}`);

  // Page B: content added by JavaScript after load.
  const b = await runPopupOn(`${base}/js.html`);
  const refB = runChecks(b.collected.url, b.collected.html, b.collected.signals);
  const rawB = runChecks(`${base}/js.html`, PAGE_B, b.collected.signals);
  console.log(`page B: extension ${b.result.score} · engine on rendered DOM ${refB.overallScore} · engine on raw HTML ${rawB.overallScore}`);
  check(b.result.score === refB.overallScore, `page B score matches the engine on the rendered page (${b.result.score} vs ${refB.overallScore})`);
  check(b.result.score !== rawB.overallScore, `page B is scored on the rendered DOM, not the raw HTML (${b.result.score} vs raw ${rawB.overallScore})`);
  check(b.result.listText.includes('Rendered by JavaScript title here'), 'page B: JavaScript-set title appears in the results');
  check(b.errors.length === 0, `no console errors in the popup${b.errors.length ? ': ' + b.errors.join(' | ') : ''}`);

  // ---- Show on page (page A) ----
  const { target: pa, popup: pp } = a;
  await pa.bringToFront();
  await pp.click('#highlight');
  await pp.waitForFunction(() => document.getElementById('hl-status').textContent.startsWith('Marked'), null, { timeout: 5000 });
  const hlText = await pp.textContent('#hl-status');
  console.log(`  highlight: ${hlText}`);
  const marks = () => pa.evaluate(() => {
    const img = document.querySelector('img');
    const cart = document.querySelector('a[href="/cart"]');
    const h4 = document.querySelector('h4');
    const cs = getComputedStyle(img);
    return {
      imgMarked: img.classList.contains('seo-guru-hl-mark') && img.classList.contains('seo-guru-hl-alt'),
      outline: `${cs.outlineStyle} ${cs.outlineWidth}`,
      linkMarked: cart.classList.contains('seo-guru-hl-link'),
      headingMarked: h4.classList.contains('seo-guru-hl-heading'),
      h1Marked: document.querySelector('h1').classList.contains('seo-guru-hl-mark'),
      labels: [...document.querySelectorAll('.seo-guru-hl-root .seo-guru-hl-label')].map((l) => l.textContent),
      anyLeft: document.querySelectorAll('[class*="seo-guru-hl-"]').length,
      injectedB: document.querySelectorAll('.seo-guru-hl-root b').length,
      imgWidth: img.getBoundingClientRect().width,
      scrollY: window.scrollY,
    };
  });
  let m = await marks();
  check(m.imgMarked && m.outline === 'solid 3px', `highlight on: image without alt is outlined (${m.outline})`);
  check(m.labels.includes('SEO Guru · No alt text'), `highlight on: image gets a "No alt text" label (${m.labels.join(' | ')})`);
  check(m.linkMarked && m.labels.includes('SEO Guru · Link has no text'), 'highlight on: link without text is marked');
  check(m.headingMarked && m.labels.some((l) => l.includes('H4 after H2')), 'highlight on: skipped heading level (H4 after H2) is marked');
  check(!m.h1Marked, 'highlight on: the single H1 is not marked');
  check(m.imgWidth === 300, `highlight doesn't change layout (image still ${m.imgWidth}px wide)`);
  check(m.injectedB === 0, 'labels contain no page HTML');
  const refAlt = refA.images.missingAlt.length;
  check(hlText.includes(`${refAlt} image${refAlt === 1 ? '' : 's'} without alt text`), `highlight count matches the engine's missing-alt count (${refAlt})`);
  check(hlText.includes(`${refA.links.noText.length} link`), `highlight count matches the engine's no-text link count (${refA.links.noText.length})`);

  if (process.env.HL_SCREENSHOT) {
    await pa.setViewportSize({ width: 900, height: 640 });
    // Shrink the spacer so every marked element fits in one shot (labels follow on resize), then put it back.
    await pa.evaluate(() => { document.querySelector('.spacer').style.height = '8px'; window.scrollTo(0, 0); window.dispatchEvent(new Event('resize')); });
    await pa.waitForTimeout(400);
    mkdirSync(dirname(process.env.HL_SCREENSHOT), { recursive: true });
    await pa.screenshot({ path: process.env.HL_SCREENSHOT });
    await pa.evaluate(() => { document.querySelector('.spacer').style.height = '900px'; });
    console.log(`  saved ${process.env.HL_SCREENSHOT}`);
    await pa.setViewportSize({ width: 380, height: 600 });
  }

  // "Show on page" for alt text scrolls the page to the image.
  await pa.evaluate(() => window.scrollTo(0, 0));
  await pp.click('#list button[data-show="alt"]');
  await pp.waitForFunction(() => document.getElementById('hl-status').textContent.startsWith('Marked'), null, { timeout: 5000 });
  await pa.waitForTimeout(1200);
  m = await marks();
  check(m.scrollY > 300, `"Show on page" scrolls to the image without alt (scrollY ${m.scrollY})`);
  check(m.labels.filter((l) => l === 'SEO Guru · No alt text').length === 1, 'showing again doesn\'t double the labels');
  for (const kind of ['link', 'heading']) {
    const btn = await pp.$(`#list button[data-show="${kind}"]`);
    if (btn) await btn.click();
    check(!!btn, `"Show on page" link for ${kind} checks`);
  }
  await pa.waitForTimeout(300);
  check(a.errors.length === 0, `no console errors while showing on page${a.errors.length ? ': ' + a.errors.join(' | ') : ''}`);

  // Toggle off removes everything.
  await pp.click('#highlight');
  await pa.waitForTimeout(200);
  m = await marks();
  check(m.anyLeft === 0 && m.labels.length === 0 && m.outline.startsWith('none'), `highlight off: all marks and labels removed (${m.anyLeft} left, outline ${m.outline})`);

  // "Check again" removes them too.
  await pp.click('#highlight');
  await pp.waitForFunction(() => document.getElementById('hl-status').textContent.startsWith('Marked'), null, { timeout: 5000 });
  await pa.bringToFront();
  await pp.click('#again');
  await pp.waitForSelector('#results:not([hidden])', { timeout: 15000 });
  m = await marks();
  const toggleOff = await pp.$eval('#highlight', (x) => !x.checked);
  check(m.anyLeft === 0 && toggleOff, `"Check again" removes the highlights and resets the toggle (${m.anyLeft} left)`);

  // ---- Side panel layout: popup.html?panel=1, opened as a tab ----
  const target = await context.newPage();
  await target.goto(`${base}/`, { waitUntil: 'load' });
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 640, height: 700 });
  const panelErrors = [];
  panel.on('pageerror', (e) => panelErrors.push(String(e)));
  panel.on('console', (x) => { if (x.type() === 'error') panelErrors.push(x.text()); });
  await panel.goto(`chrome-extension://${extId}/popup.html?panel=1`);
  await panel.waitForFunction(() => document.documentElement.dataset.view === 'panel');
  const layout = await panel.evaluate(() => ({ body: document.body.getBoundingClientRect().width, side: document.getElementById('side-panel').hidden }));
  check(layout.body > 600, `side panel layout uses the full width (${layout.body}px in a 640px window; the popup is 380px)`);
  check(layout.side, 'side panel: "Open in side panel" button is hidden there');
  await target.bringToFront();
  await panel.click('#analyze');
  await panel.waitForSelector('#results:not([hidden])', { timeout: 15000 });
  const forText = await panel.evaluate(() => ({ title: document.getElementById('page-title').textContent, url: document.getElementById('page').textContent }));
  check(forText.url === `${base}/` && forText.title.includes('Handmade'), `side panel shows which page the results are for (${forText.title} · ${forText.url})`);
  // Switching tabs: the panel says the results are for another tab; Check again checks the new one.
  const other = await context.newPage();
  await other.goto(`${base}/js.html`, { waitUntil: 'load' });
  await other.waitForTimeout(300);
  await other.bringToFront();
  await panel.waitForFunction(() => !document.getElementById('stale').hidden, null, { timeout: 5000 }).catch(() => {});
  const stale = await panel.evaluate(() => (document.getElementById('stale').hidden ? '' : document.getElementById('stale').textContent));
  check(stale.includes('another tab'), `side panel notices the tab changed ("${stale}")`);
  await panel.click('#again');
  await panel.waitForSelector('#results:not([hidden])', { timeout: 15000 });
  const again = await panel.evaluate(() => ({ url: document.getElementById('page').textContent, stale: document.getElementById('stale').hidden }));
  check(again.url === `${base}/js.html` && again.stale, `side panel "Check again" checks the tab you're on now (${again.url})`);
  check(panelErrors.length === 0, `no console errors in the side panel layout${panelErrors.length ? ': ' + panelErrors.join(' | ') : ''}`);

  // The popup itself, opened as a tab, offers the side panel; try opening it (a real click is a user gesture).
  const tabView = await context.newPage();
  await tabView.goto(`chrome-extension://${extId}/popup.html`);
  await tabView.waitForFunction(() => !!document.documentElement.dataset.view);
  const tabInfo = await tabView.evaluate(() => ({ view: document.documentElement.dataset.view, side: !document.getElementById('side-panel').hidden }));
  check(tabInfo.view === 'tab' && tabInfo.side, `popup.html in a tab: layout "${tabInfo.view}", "Open in side panel" shown`);
  await tabView.click('#side-panel');
  await tabView.waitForTimeout(500);
  const sideStatus = await tabView.textContent('#status');
  const panels = await tabView.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).map((c) => c.documentUrl));
  console.log(`  sidePanel.open from a click: ${sideStatus ? `"${sideStatus}"` : 'no error'}; side panel contexts: ${JSON.stringify(panels)}`);
  check(!sideStatus && panels.some((u) => u.endsWith('/popup.html')), '"Open in side panel" (Side panel button) opens popup.html in the side panel');
  const real = await attachExtensionView(tabView, extId);
  check(!!real, 'the real side panel can be reached (through the DevTools protocol)');
  if (real) {
    // The real side panel: detected as the panel (not the popup), and it checks the active tab.
    const info = await real.eval(`({ view: document.documentElement.dataset.view, side: document.getElementById('side-panel').hidden, w: document.body.getBoundingClientRect().width })`);
    check(info.view === 'panel' && info.side, `real side panel: layout "${info.view}" (${info.w}px wide), no side-panel button`);
    await target.bringToFront();
    await real.eval(`document.getElementById('analyze').click()`);
    const url = await real.waitFor(`!document.getElementById('results').hidden && document.getElementById('page').textContent`);
    check(url === `${base}/`, `real side panel checks the active tab (test copy with host permission): ${url}`);
  }

  // The real toolbar popup (chrome.action.openPopup): it must keep the fixed 380px popup layout.
  const popupOpened = await tabView.evaluate(() => chrome.action.openPopup().then(() => 'ok', (e) => String(e?.message ?? e)));
  await tabView.waitForTimeout(500);
  const realPopup = popupOpened === 'ok' ? await attachExtensionView(tabView, extId) : null;
  if (realPopup) {
    const info = await realPopup.eval(`({ view: document.documentElement.dataset.view, w: document.body.getBoundingClientRect().width, side: !document.getElementById('side-panel').hidden })`);
    check(info.view === 'popup' && info.w === 380 && info.side, `real toolbar popup: layout "${info.view}", ${info.w}px wide, "Open in side panel" shown`);
  } else console.log(`  real toolbar popup: couldn't be opened here (${popupOpened})`);

  // activeTab and the side panel: the shipped copy (no host permission) in a real side panel, clicked there.
  const plainTab = await context.newPage();
  await plainTab.goto(`chrome-extension://${plainId}/popup.html`);
  await plainTab.waitForFunction(() => !!document.documentElement.dataset.view);
  await plainTab.click('#side-panel');
  await plainTab.waitForTimeout(500);
  const plainPanel = await attachExtensionView(plainTab, plainId);
  check(!!plainPanel, 'the shipped copy opens in a real side panel too');
  if (plainPanel) {
    await target.bringToFront();
    // Runtime.evaluate with userGesture: a click inside the side panel.
    await plainPanel.eval(`document.getElementById('analyze').click()`);
    const msg = await plainPanel.waitFor(`!document.getElementById('start').hidden && !/Checking/.test(document.getElementById('status').textContent) && document.getElementById('status').textContent`);
    console.log(`  shipped copy in a real side panel, no icon click on the tab: "${msg}"`);
    check(/click its icon/i.test(msg), 'real side panel without an activeTab grant: a click in the panel does not grant access, and it says what to do');
  }

  // ---- No access to the tab (as in a side panel on a tab you haven't clicked the icon on) ----
  const noGrant = await context.newPage();
  await noGrant.goto(`chrome-extension://${plainId}/popup.html?panel=1`);
  await target.bringToFront();
  await noGrant.click('#analyze');
  await noGrant.waitForFunction(() => !document.getElementById('start').hidden && !/Checking/.test(document.getElementById('status').textContent) && document.getElementById('status').textContent, null, { timeout: 10000 });
  const denied = await noGrant.textContent('#status');
  check(/click its icon/i.test(denied), `no access to the tab: explains what to do ("${denied}")`);

  // ---- Connect to SEO Guru, Save to my account, token refresh, Disconnect ----
  // The sign-in window itself (chrome.identity.launchWebAuthFlow) can't be driven headless: in the service worker it is
  // replaced by a stand-in that answers like SEO Guru's /connect page, and the worker's fetch answers like the token
  // endpoint. Everything else (PKCE, state, storage, the popup, the API calls) is the shipped code.
  {
    let sw = context.serviceWorkers().find((w) => w.url().startsWith(`chrome-extension://${extId}/`));
    if (!sw) sw = await context.waitForEvent('serviceworker', { predicate: (w) => w.url().startsWith(`chrome-extension://${extId}/`), timeout: 10000 });
    await sw.evaluate(() => {
      self.__calls = [];
      chrome.identity.launchWebAuthFlow = async ({ url }) => {
        self.__authUrl = url;
        const u = new URL(url);
        return `${u.searchParams.get('redirect_uri')}?code=sg_ac_test&state=${encodeURIComponent(u.searchParams.get('state'))}`;
      };
      self.fetch = async (url, init = {}) => {
        self.__calls.push({ url: String(url), method: init.method, body: init.body ?? null, auth: init.headers?.Authorization ?? null });
        const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
        if (String(url).endsWith('/api/oauth/token')) return json({ access_token: 'sg_at_' + 'a'.repeat(43), refresh_token: 'sg_rt_' + 'a'.repeat(43), expires_in: 3600, token_type: 'Bearer' });
        if (String(url).endsWith('/api/v1/me')) return json({ user: { email: 'me@example.com' }, organization: { name: 'My workspace' } });
        return new Response('{}', { status: 404 });
      };
    });

    const target = await context.newPage();
    await target.goto(`${base}/`, { waitUntil: 'load' });
    const pop = await context.newPage();
    const popErrors = [];
    pop.on('pageerror', (e) => popErrors.push(String(e)));
    await pop.goto(`chrome-extension://${extId}/popup.html`);
    await pop.waitForSelector('#account:not([hidden])');
    check(!(await pop.isHidden('#connect')) && (await pop.isHidden('#save')), 'account: not connected shows "Connect to SEO Guru", no Save button');

    await pop.click('#connect');
    await pop.waitForFunction(() => /as me@example\.com/.test(document.getElementById('account-text').textContent), null, { timeout: 10000 });
    const flow = await sw.evaluate(() => ({ authUrl: self.__authUrl, calls: self.__calls, redirect: chrome.identity.getRedirectURL('oauth') }));
    const auth = new URL(flow.authUrl);
    const tokenCall = flow.calls.find((c) => c.url.endsWith('/api/oauth/token'));
    const tokenBody = new URLSearchParams(tokenCall?.body ?? '');
    const { createHash } = await import('node:crypto');
    check(
      auth.origin === 'https://seoguru.anupammondal.in' && auth.pathname === '/connect' && auth.searchParams.get('client_id') === 'chrome' &&
        auth.searchParams.get('code_challenge_method') === 'S256' && auth.searchParams.get('redirect_uri') === `https://${extId}.chromiumapp.org/oauth`,
      `connect: opens SEO Guru's /connect with PKCE S256 and the chromiumapp.org redirect (${auth.searchParams.get('redirect_uri')})`,
    );
    check(
      tokenBody.get('grant_type') === 'authorization_code' && tokenBody.get('code') === 'sg_ac_test' && tokenBody.get('redirect_uri') === flow.redirect &&
        createHash('sha256').update(tokenBody.get('code_verifier') ?? '').digest('base64url') === auth.searchParams.get('code_challenge'),
      'connect: the code is exchanged with the matching PKCE verifier',
    );
    check(!(await pop.isHidden('#disconnect')) && (await pop.isHidden('#connect')), 'connect: shows who is connected, with Disconnect');

    // Save a check of page A
    const saves = [];
    await context.route('https://seoguru.anupammondal.in/api/v1/audits', async (r) => {
      const req = r.request();
      saves.push({ auth: req.headers().authorization, body: JSON.parse(req.postData() ?? '{}') });
      await r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ site: { id: 's1', name: '127.0.0.1' }, issues: { fixed: ['x', 'y'], newIssues: ['z'], stillOpen: [] } }) });
    });
    await target.bringToFront();
    await pop.click('#analyze');
    await pop.waitForSelector('#results:not([hidden])', { timeout: 15000 });
    check(!(await pop.isHidden('#save')), 'connected: results have "Save to my account"');
    await pop.click('#save');
    await pop.waitForFunction(() => /^Saved to /.test(document.getElementById('save-status').textContent), null, { timeout: 10000 });
    const saveText = await pop.textContent('#save-status');
    const shownScore = Number(await pop.textContent('#score'));
    check(
      saves.length === 1 && saves[0].auth === 'Bearer sg_at_' + 'a'.repeat(43) && saves[0].body.report?.overallScore === shownScore && saves[0].body.report?.url?.startsWith(base),
      `save: sends this check (score ${shownScore}) with the access token`,
    );
    check(/Saved to 127\.0\.0\.1 \(2 fixed, 1 new since the last saved check\)/.test(saveText), `save: says what changed ("${saveText}")`);

    // An expired access token is refreshed first (rotation saved), then the save goes through
    const refreshes = [];
    await context.route('https://seoguru.anupammondal.in/api/oauth/token', async (r) => {
      refreshes.push(new URLSearchParams(r.request().postData() ?? ''));
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: 'sg_at_' + 'b'.repeat(43), refresh_token: 'sg_rt_' + 'b'.repeat(43), expires_in: 3600 }) });
    });
    await pop.evaluate(async () => {
      const { seoGuruAccount: a } = await chrome.storage.local.get('seoGuruAccount');
      await chrome.storage.local.set({ seoGuruAccount: { ...a, expiresAt: Date.now() - 1000 } });
    });
    await pop.click('#save');
    await pop.waitForFunction((n) => document.getElementById('save-status').textContent.startsWith('Saved') && !document.getElementById('save').disabled, null, { timeout: 10000 });
    const stored = await pop.evaluate(async () => (await chrome.storage.local.get('seoGuruAccount')).seoGuruAccount);
    check(
      refreshes.length === 1 && refreshes[0].get('grant_type') === 'refresh_token' && refreshes[0].get('refresh_token') === 'sg_rt_' + 'a'.repeat(43) &&
        stored.refreshToken === 'sg_rt_' + 'b'.repeat(43) && saves.at(-1).auth === 'Bearer sg_at_' + 'b'.repeat(43),
      'refresh: an expired token is renewed once, the rotated pair is kept, and the save uses the new token',
    );

    // A 401 (disconnected on the website) forgets the connection and says so
    await context.route('https://seoguru.anupammondal.in/api/v1/audits', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"x"}' }));
    await pop.click('#save');
    await pop.waitForFunction(() => /ended/.test(document.getElementById('save-status').textContent), null, { timeout: 10000 });
    await pop.waitForSelector('#connect:not([hidden])');
    check(await pop.isHidden('#save'), 'disconnected on the website: the extension forgets the tokens and offers Connect again');

    // Disconnect from the extension revokes on SEO Guru
    await pop.evaluate(() => chrome.storage.local.set({ seoGuruAccount: { accessToken: 'sg_at_x', refreshToken: 'sg_rt_' + 'c'.repeat(43), expiresAt: Date.now() + 3600e3, email: null, workspace: null } }));
    await pop.waitForSelector('#disconnect:not([hidden])');
    const revokes = [];
    await context.route('https://seoguru.anupammondal.in/api/oauth/revoke', async (r) => {
      revokes.push(new URLSearchParams(r.request().postData() ?? '').get('token'));
      await r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await pop.click('#disconnect');
    await pop.waitForSelector('#connect:not([hidden])');
    const left = await pop.evaluate(async () => (await chrome.storage.local.get('seoGuruAccount')).seoGuruAccount ?? null);
    check(revokes[0] === 'sg_rt_' + 'c'.repeat(43) && left === null, 'disconnect: revokes the refresh token on SEO Guru and clears it here');
    check(popErrors.length === 0, `account flow: no popup errors (${popErrors.join('; ')})`);
    await pop.close();
    await target.close();
  }

  // ---- The shipped manifest gives no install warnings (sidePanel, activeTab and scripting have none) ----
  const shipped = readFileSync(join(root, 'dist/manifest.json'), 'utf8');
  const warnings = await noGrant.evaluate((m) => new Promise((done) => chrome.management.getPermissionWarningsByManifest(m, done)), shipped);
  check(Array.isArray(warnings) && warnings.length === 0, `shipped manifest has no permission warnings (${JSON.stringify(warnings)})`);
  const shippedJson = JSON.parse(shipped);
  check(shippedJson.permissions.includes('sidePanel') && shippedJson.side_panel?.default_path === 'popup.html' && !shippedJson.host_permissions, 'manifest: sidePanel permission and side_panel path, no host permissions');
  check(shippedJson.permissions.includes('identity') && shippedJson.permissions.includes('storage') && shippedJson.background?.service_worker === 'background.js', 'manifest: identity and storage for Connect to SEO Guru, background worker');

  if (process.env.DUMP_DIR) {
    mkdirSync(process.env.DUMP_DIR, { recursive: true });
    writeFileSync(join(process.env.DUMP_DIR, 'page-a.json'), JSON.stringify({ ...a.collected, raw: PAGE_A, extensionScore: a.result.score }, null, 2));
    writeFileSync(join(process.env.DUMP_DIR, 'page-b.json'), JSON.stringify({ ...b.collected, raw: PAGE_B, extensionScore: b.result.score }, null, 2));
  }
} catch (e) {
  console.error(e);
  failures.push(String(e));
} finally {
  await context.close();
  server.close();
  rmSync(scratch, { recursive: true, force: true });
}
if (failures.length) { console.error(`\n${failures.length} failed`); exitCode = 1; } else console.log('\nall passed');
process.exit(exitCode);
