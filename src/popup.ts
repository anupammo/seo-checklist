import { runChecks } from '@/lib/checks';
import { guideFor } from '@/lib/checkGuides';
import { CATEGORIES, counts, grade } from '@/lib/score';
import type { SEOAnalysis, SEOCheck } from '@/lib/types';
import { collectPage } from './collect';

const APP = 'https://seoguru.anupammondal.in';
const UTM = 'utm_source=seo-checklist&utm_medium=extension';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const STATUS_LABEL: Record<SEOCheck['status'], string> = { good: 'Good', warning: 'Improve', error: 'Fix', info: 'Info' };

let checkedUrl = '';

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
  $('page').textContent = a.url;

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

async function analyze() {
  setStatus('Checking this page…');
  $('results').hidden = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) {
      setStatus('Open a website (http or https) to check it. Chrome doesn’t let extensions read its own pages or the Web Store.');
      $('start').hidden = false;
      return;
    }
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectPage });
    const page = res?.result;
    if (!page) throw new Error('no result');
    checkedUrl = page.url;
    render(runChecks(page.url, page.html, page.signals));
    setStatus('');
  } catch {
    setStatus('This page couldn’t be read. Reload it and try again.');
    $('start').hidden = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $('analyze').addEventListener('click', analyze);
  $('again').addEventListener('click', analyze);
  $('full').addEventListener('click', () => {
    if (checkedUrl) chrome.tabs.create({ url: `${APP}/?url=${encodeURIComponent(checkedUrl)}&${UTM}` });
  });
});
