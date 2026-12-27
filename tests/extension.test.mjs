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
// Optional env: SCREENSHOT=<png path> saves the popup with results (2x). DUMP_DIR=<dir> saves what the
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
<img src="/mug.png" width="300" height="200">
<h2>Glazes</h2>
<p>Blue, white and speckled oat. <a href="/about">About the studio</a>.</p>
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
  if (path === '/mug.png') return send(200, 'image/png', Buffer.alloc(0));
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
const context = await chromium.launchPersistentContext(join(scratch, 'profile'), {
  channel: 'chromium', // full Chromium in new headless mode; the headless shell can't load extensions
  headless: true,
  args: [`--disable-extensions-except=${realExt}`, `--load-extension=${realExt}`],
  viewport: { width: 380, height: 600 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
});
// The extension id, read from chrome://extensions.
const extPage = await context.newPage();
await extPage.goto('chrome://extensions');
const extId = await extPage.evaluate((path) => new Promise((done) =>
  chrome.developerPrivate.getExtensionsInfo((list) => done(list.find((x) => x.path === path)?.id))), realExt);
await extPage.close();
if (!extId) throw new Error('extension did not load');

// Don't need SEO Guru to answer; we only check which URL "Full report" opens.
await context.route('https://seoguru.anupammondal.in/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));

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
