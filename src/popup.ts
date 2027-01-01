import { runChecks } from '@/lib/checks';
import { guideFor } from '@/lib/checkGuides';
import { CATEGORIES, counts, grade } from '@/lib/score';
import type { SEOAnalysis, SEOCheck } from '@/lib/types';
import { collectPage } from './collect';
import { HIGHLIGHT_CSS, clearHighlights, highlightPage, type HighlightKind, type HighlightResult } from './highlight';
import { ACCOUNT_KEY, AccountError, canConnect, disconnect, readAccount, saveReport } from './account';

const APP = 'https://seoguru.anupammondal.in';
const UTM = 'utm_source=seo-checklist&utm_medium=extension';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const STATUS_LABEL: Record<SEOCheck['status'], string> = { good: 'Good', warning: 'Improve', error: 'Fix', info: 'Info' };
/** Checks whose problems "Show on page" can point at. */
const SHOWABLE: Record<string, HighlightKind> = {
  'images-alt': 'alt',
  'link-text': 'link',
  'h1-tag': 'heading',
  'h2-tags': 'heading',
  'heading-structure': 'heading',
};

/**
 * Where this page is open. The same popup.html is the toolbar popup (fixed 380px), the side panel and, in tests,
 * a normal tab. `?panel=1` forces the side-panel layout.
 */
type View = 'popup' | 'panel' | 'tab';
let view: View = 'panel';
let ownTabId: number | undefined;
let windowId: number | undefined;

let checkedUrl = '';
let lastAnalysis: SEOAnalysis | null = null;
let checkedTabId: number | undefined;
/** Tabs that have our outline stylesheet inserted, so it is removed exactly once. */
const cssTabs = new Set<number>();

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text; // page text is never parsed as HTML
  return node;
}

function setStatus(text: string) {
  $('status').textContent = text;
}

function helpLink(id: string) {
  return el('a', { href: `${APP}/help/checks/${encodeURIComponent(id)}?${UTM}`, target: '_blank', rel: 'noopener' }, 'How to fix');
}

/** Chrome's refusal when the extension has no access to a tab (activeTab wasn't granted for it). */
const noAccess = (e: unknown) => /cannot access|must request permission|activeTab|cannot be scripted/i.test(String((e as Error)?.message ?? e));

const ACCESS_HELP =
  'Chrome lets SEO Checklist read a page only after you click its icon on that page. Click the SEO Checklist icon in the toolbar on this tab, then press Check again here.';

function checkItem(c: SEOCheck, a: SEOAnalysis) {
  const li = el('li');
  const head = el('div', { class: 'check-head' });
  head.append(el('span', { class: `pill ${c.status}` }, STATUS_LABEL[c.status]), el('span', { class: 'check-name' }, c.name));
  li.append(head, el('p', { class: 'msg' }, c.message));
  if (c.status === 'good') return li;
  if (c.recommendation) li.append(el('p', { class: 'rec' }, c.recommendation));
  const guide = guideFor(c.id);
  const row = el('div', { class: 'row' });
  // The same copy-paste starting point as the app's report, filled in with this page's details.
  const code = guide?.code?.(a);
  if (code) {
    li.append(el('pre', { class: 'code', 'aria-label': `Fix code (${code.lang})` }, code.snippet));
    const copy = el('button', { class: 'btn small', type: 'button' }, 'Copy fix');
    copy.addEventListener('click', async () => {
      await navigator.clipboard.writeText(code.snippet);
      copy.textContent = 'Copied';
      setTimeout(() => (copy.textContent = 'Copy fix'), 1500);
    });
    row.append(copy);
  }
  const kind = SHOWABLE[c.id];
  if (kind) {
    const show = el('button', { class: 'linkbtn', type: 'button', 'data-show': kind }, 'Show on page');
    show.addEventListener('click', () => showOnPage(kind));
    row.append(show);
  }
  row.append(helpLink(c.id));
  li.append(row);
  return li;
}

const ORDER: Record<SEOCheck['status'], number> = { error: 0, warning: 1, info: 2, good: 3 };

function render(a: SEOAnalysis) {
  const g = grade(a.overallScore);
  const tone = a.overallScore >= 80 ? 'good' : a.overallScore >= 60 ? 'info' : a.overallScore >= 40 ? 'warning' : 'error';
  const score = $('score');
  score.className = `score ${tone}`;
  score.textContent = String(a.overallScore);
  $('grade').textContent = `${g.label} · ${a.overallScore} out of 100`;
  const n = counts(a.checks);
  $('counts').textContent = `${n.error} to fix · ${n.warning} to improve · ${n.good} good`;
  $('page-title').textContent = a.pageTitle || 'Untitled page';
  $('page').textContent = a.url;
  $('checked-at').textContent = `Checked at ${new Date(a.analyzedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

  const list = $('list');
  list.replaceChildren();
  for (const name of CATEGORIES) {
    const checks = a.checks.filter((c) => c.category === name).sort((x, y) => ORDER[x.status] - ORDER[y.status]);
    if (!checks.length) continue;
    const max = checks.reduce((s, c) => s + c.maxScore, 0);
    const got = checks.reduce((s, c) => s + c.score, 0);
    const problems = checks.filter((c) => c.status === 'error' || c.status === 'warning').length;
    const details = el('details', { class: 'cat' });
    if (problems) details.open = true;
    const summary = el('summary');
    summary.append(el('span', {}, name));
    summary.append(el('span', { class: `cat-score ${problems ? 'warning' : 'good'}` }, max ? `${Math.round((got / max) * 100)}%` : 'Not scored'));
    const ul = el('ul', { class: 'checks' });
    checks.forEach((c) => ul.append(checkItem(c, a)));
    details.append(summary, ul);
    list.append(details);
  }
  $('start').hidden = true;
  $('results').hidden = false;
}

// ---- Show on page ----

function setStale(text: string) {
  const p = $('stale');
  p.textContent = text;
  p.hidden = !text;
}

function hlSummary(r: HighlightResult) {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (r.alt) parts.push(plural(r.alt, 'image without alt text', 'images without alt text'));
  if (r.link) parts.push(plural(r.link, 'link without text', 'links without text'));
  if (r.heading) parts.push(plural(r.heading, 'heading problem', 'heading problems'));
  parts.push(...r.page);
  return parts.length ? `Marked on the page: ${parts.join(' · ')}.` : 'Nothing to mark: no missing alt text, empty links or heading problems.';
}

async function removeHighlights(tabId: number | undefined) {
  if (tabId === undefined) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: clearHighlights });
  } catch {
    // The tab was closed or navigated; its highlights went with it.
  }
  if (cssTabs.delete(tabId)) await chrome.scripting.removeCSS({ target: { tabId }, css: HIGHLIGHT_CSS, origin: 'USER' }).catch(() => {});
}

/** Turns the toggle off and removes everything from the page. */
async function hideOnPage() {
  ($('highlight') as HTMLInputElement).checked = false;
  $('hl-status').textContent = '';
  await removeHighlights(checkedTabId);
}

/** Draws the highlights on the checked tab; with `focus`, also scrolls to the first problem of that kind. */
async function drawOnPage(focus: HighlightKind | null): Promise<HighlightResult | null> {
  const tabId = checkedTabId;
  const toggle = $('highlight') as HTMLInputElement;
  if (tabId === undefined) return null;
  try {
    if (!cssTabs.has(tabId)) {
      await chrome.scripting.insertCSS({ target: { tabId }, css: HIGHLIGHT_CSS, origin: 'USER' });
      cssTabs.add(tabId);
    }
    const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: highlightPage, args: [focus] });
    const r = res?.result as HighlightResult | undefined;
    if (!r) throw new Error('no result');
    toggle.checked = true;
    $('hl-status').textContent = hlSummary(r);
    return r;
  } catch (e) {
    toggle.checked = false;
    $('hl-status').textContent = noAccess(e)
      ? view === 'popup'
        ? 'This page can’t be marked. Reload it and press Check again.'
        : ACCESS_HELP
      : 'The page changed since it was checked. Press Check again, then try again.';
    return null;
  }
}

async function showOnPage(kind: HighlightKind) {
  const r = await drawOnPage(kind);
  const what = kind === 'alt' ? 'image' : kind;
  if (r && !r.scrolled) $('hl-status').textContent = `${hlSummary(r)} No ${what} with this problem is visible on the page (it may be hidden), so there’s nothing to scroll to.`;
}

// ---- SEO Guru account ----

async function showAccount() {
  if (!canConnect()) return; // Firefox: not yet (SEO Guru doesn't accept its sign-in address)
  const a = await readAccount();
  $('account').hidden = false;
  $('account-text').textContent = a
    ? `Connected to SEO Guru${a.email ? ` as ${a.email}` : ''}${a.workspace ? ` · ${a.workspace}` : ''}. Saved checks keep your history there.`
    : 'Connect to your SEO Guru account to save checks and keep the history of each site.';
  $('connect').hidden = !!a;
  $('disconnect').hidden = !a;
  $('save').hidden = !a;
}

function connectAccount() {
  const btn = $<HTMLButtonElement>('connect');
  btn.disabled = true;
  $('account-text').textContent = 'A SEO Guru window opens: sign in and press Connect.';
  chrome.runtime.sendMessage({ type: 'connect' }, (r: { ok: boolean; error?: string } | undefined) => {
    btn.disabled = false;
    if (chrome.runtime.lastError || !r) return; // the popup was closed and reopened; storage changes update it
    if (!r.ok) $('account-text').textContent = r.error ?? 'Connecting didn’t finish. Try again.';
  });
}

async function saveToAccount() {
  if (!lastAnalysis) return;
  const btn = $<HTMLButtonElement>('save');
  const status = $('save-status');
  btn.disabled = true;
  status.textContent = 'Saving…';
  try {
    const r = await saveReport(lastAnalysis);
    status.replaceChildren();
    if (r.duplicate) {
      status.textContent = 'Already saved.';
    } else {
      const changes = [r.fixed && `${r.fixed} fixed`, r.newIssues && `${r.newIssues} new`].filter(Boolean).join(', ');
      status.append(`Saved to ${r.siteName}${changes ? ` (${changes} since the last saved check)` : ''}. `);
      status.append(el('a', { href: `${APP}/?${UTM}`, target: '_blank', rel: 'noopener' }, 'Open SEO Guru'));
    }
  } catch (e) {
    status.textContent = e instanceof AccountError ? e.message : 'Saving failed. Try again.';
  } finally {
    btn.disabled = false;
  }
}

// ---- Checking ----

const STORE_PAGE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons|addons\.mozilla\.org)/;

async function analyze() {
  await hideOnPage(); // "Check again" always starts from a clean page
  setStale('');
  setStatus('Checking this page…');
  $('results').hidden = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // Without access to a tab (side panel, no activeTab grant) its url is hidden; the read below then says why.
    if (!tab?.id || (tab.url && (!/^https?:/.test(tab.url) || STORE_PAGE.test(tab.url)))) {
      setStatus('Open a website (http or https) to check it. Browsers don’t let extensions read their own pages or the add-on stores.');
      $('start').hidden = false;
      return;
    }
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectPage });
    const page = res?.result;
    if (!page) throw new Error('no result');
    checkedUrl = page.url;
    checkedTabId = tab.id;
    lastAnalysis = runChecks(page.url, page.html, page.signals);
    render(lastAnalysis);
    $('save-status').textContent = '';
    setStatus('');
  } catch (e) {
    // The side panel has no activeTab grant of its own: a tab it hasn't been given access to can't be read.
    setStatus(view !== 'popup' && noAccess(e) ? ACCESS_HELP : 'This page couldn’t be read. Reload it and try again.');
    $('start').hidden = false;
  }
}

function openSidePanel() {
  if (windowId === undefined) return;
  // Called straight from the click: Chrome only opens the side panel in response to a user gesture.
  chrome.sidePanel
    .open({ windowId })
    .then(() => {
      if (view === 'popup') window.close();
    })
    .catch(() => setStatus('The side panel couldn’t be opened in this browser.'));
}

async function detectView(): Promise<View> {
  if (new URLSearchParams(location.search).has('panel')) return 'panel';
  if (chrome.extension.getViews({ type: 'popup' }).includes(window)) return 'popup';
  const tab = await chrome.tabs.getCurrent();
  ownTabId = tab?.id;
  return tab ? 'tab' : 'panel';
}

document.addEventListener('DOMContentLoaded', async () => {
  $('analyze').addEventListener('click', analyze);
  $('again').addEventListener('click', analyze);
  $('full').addEventListener('click', () => {
    if (checkedUrl) chrome.tabs.create({ url: `${APP}/?url=${encodeURIComponent(checkedUrl)}&${UTM}` });
  });
  $('highlight').addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).checked) drawOnPage(null);
    else hideOnPage();
  });
  $('side-panel').addEventListener('click', openSidePanel);
  $('connect').addEventListener('click', connectAccount);
  $('disconnect').addEventListener('click', async () => {
    await disconnect();
    $('save-status').textContent = '';
  });
  $('save').addEventListener('click', saveToAccount);
  chrome.storage?.onChanged.addListener((changes, area) => {
    if (area === 'local' && ACCOUNT_KEY in changes) void showAccount();
  });
  void showAccount();

  view = await detectView();
  document.documentElement.dataset.view = view;
  windowId = (await chrome.windows.getCurrent()).id;
  // The side panel button: in the popup (and in a tab), where the browser supports it.
  $('side-panel').hidden = view === 'panel' || typeof chrome.sidePanel?.open !== 'function';

  // The side panel stays open while you move between tabs: say when the results are for another tab.
  chrome.tabs.onActivated.addListener((info) => {
    if (info.windowId !== windowId || info.tabId === ownTabId || checkedTabId === undefined) return;
    setStale(
      info.tabId === checkedTabId ? '' : `These results are for another tab (${checkedUrl}). Press Check again to check the tab you’re on.`,
    );
  });
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (tabId !== checkedTabId || info.status !== 'loading') return;
    // A reload or a new page removes the highlights with the old page.
    ($('highlight') as HTMLInputElement).checked = false;
    $('hl-status').textContent = '';
    cssTabs.delete(tabId);
    setStale('This page has reloaded or changed since it was checked. Press Check again for fresh results.');
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    if (tabId === checkedTabId) setStale('The checked tab was closed. Press Check again to check the tab you’re on.');
  });
});
