import { load, type CheerioAPI } from 'cheerio';

export interface SiteSignals {
  /** Body of /robots.txt, or null when it could not be fetched. */
  robotsTxt?: string | null;
  /** True when /sitemap.xml (or a sitemap listed in robots.txt) returned a valid sitemap. */
  sitemapFound?: boolean;
  /** True when /llms.txt returned a plain-text or Markdown file. */
  llmsTxtFound?: boolean;
  /**
   * True when the HTML was read from the browser after scripts ran (the SEO Checklist extension).
   * False or missing means the raw HTML the server sent (the app's audit). Changes wording only, never scores.
   */
  rendered?: boolean;
}

export interface LinkInfo {
  url: string;
  text: string;
}

export interface ImageInfo {
  src: string;
  alt: string | null;
  hasSize: boolean;
}

/** Everything the checks need, read once from a real HTML parse (cheerio / parse5). */
export interface PageContext {
  url: URL;
  html: string;
  signals: SiteSignals;
  /** True when the HTML is the rendered page (after JavaScript), from `signals.rendered`. */
  rendered: boolean;
  lang: string;
  title: string;
  metaDescription: string;
  h1: string[];
  h2Count: number;
  h3Count: number;
  canonical: string;
  /** Best icon for the site: apple-touch-icon, else the largest declared icon, else /favicon.ico */
  favicon: string;
  viewport: string;
  robots: string;
  schemaBlocks: number;
  schemaTypes: string[];
  og: { title: string; description: string; image: string; url: string };
  twitter: { card: string; title: string };
  hasAnalytics: boolean;
  /** Which analytics tool was found, when one was */
  analyticsName: string | null;
  internalLinks: LinkInfo[];
  externalLinks: LinkInfo[];
  noTextLinks: LinkInfo[];
  images: ImageInfo[];
  wordCount: number;
  /** Form fields (input/select/textarea) that have no accessible label. */
  unlabeledFields: string[];
  /** Buttons with no text, aria-label or title. */
  emptyButtons: number;
}

/** Google Analytics / Tag Manager detection that does not fire on any random "G-" or "UA-" text. */
const ANALYTICS: Array<[string, RegExp]> = [
  [
    'Google Analytics / Tag Manager',
    /googletagmanager\.com\/(gtag\/js|gtm\.js)|google-analytics\.com\/(analytics|ga|urchin)\.js|gtag\(\s*['"]config['"]\s*,\s*['"](G|UA|AW)-[A-Z0-9-]+['"]|['"]GTM-[A-Z0-9]{4,}['"]/i,
  ],
  ['Plausible', /plausible\.io\/js\/|\/js\/plausible[\w.-]*\.js/i],
  ['PostHog', /posthog\.init\(|[\w-]+\.i\.posthog\.com|cdn\.posthog\.com/i],
  ['Matomo', /\/matomo\.(js|php)|\/piwik\.(js|php)|_paq\.push\(/i],
  ['Fathom', /cdn\.usefathom\.com\/script\.js/i],
  ['Umami', /cloud\.umami\.is\/script\.js|\/umami\.js|data-website-id="[0-9a-f-]{36}"/i],
  ['Vercel Web Analytics', /\/_vercel\/insights\/script\.js/i],
  ['Cloudflare Web Analytics', /static\.cloudflareinsights\.com\/beacon/i],
  ['Microsoft Clarity', /clarity\.ms\/tag\//i],
];

/** Name of the first analytics tool found in the page source, or null. */
export function analyticsTool(html: string): string | null {
  return ANALYTICS.find(([, re]) => re.test(html))?.[0] ?? null;
}

export function detectAnalytics(html: string): boolean {
  return analyticsTool(html) !== null;
}

/** Chooses the site's icon. Only http(s) URLs (or small inline data: images) are returned. */
export function pickFavicon($: CheerioAPI, pageUrl: URL): string {
  const candidates: Array<{ href: string; score: number }> = [];
  $('link[rel][href]').each((_, el) => {
    const rel = ($(el).attr('rel') || '').toLowerCase().split(/\s+/);
    const isTouch = rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed');
    if (!isTouch && !rel.includes('icon')) return;
    const raw = ($(el).attr('href') || '').trim();
    let href: string;
    if (/^data:image\//i.test(raw)) {
      if (raw.length > 8000) return;
      href = raw;
    } else {
      try {
        const u = new URL(raw, pageUrl);
        if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
        href = u.toString();
      } catch {
        return;
      }
    }
    const size = Math.max(0, ...($(el).attr('sizes') || '').split(/\s+/).map((s) => parseInt(s, 10) || 0));
    const svg = /\.svg(\?|$)/i.test(href) || /svg/i.test($(el).attr('type') || '');
    candidates.push({ href, score: (isTouch ? 1000 : 0) + (svg ? 500 : 0) + size });
  });
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.href ?? new URL('/favicon.ico', pageUrl).toString();
}

const clean = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();

function collectSchemaTypes(node: unknown, out: string[]) {
  if (Array.isArray(node)) {
    node.forEach((n) => collectSchemaTypes(n, out));
  } else if (node && typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const t = obj['@type'];
    if (typeof t === 'string') out.push(t);
    else if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && out.push(x));
    if (obj['@graph']) collectSchemaTypes(obj['@graph'], out);
  }
}

export function buildContext(pageUrl: string, html: string, signals: SiteSignals = {}): PageContext {
  const $ = load(html);
  const url = new URL(pageUrl);
  const meta = (attr: 'name' | 'property', key: string) =>
    clean(
      $(`meta[${attr}]`)
        .filter((_, el) => ($(el).attr(attr) || '').toLowerCase() === key)
        .first()
        .attr('content'),
    );

  // Structured data: count every JSON-LD block, read types from valid JSON (incl. @graph)
  const schemaTypes: string[] = [];
  const schemaScripts = $('script[type="application/ld+json" i]');
  schemaScripts.each((_, el) => {
    try {
      collectSchemaTypes(JSON.parse($(el).text()), schemaTypes);
    } catch {
      const m = $(el)
        .text()
        .match(/"@type"\s*:\s*"([^"]+)"/);
      if (m) schemaTypes.push(m[1]);
    }
  });

  // Links: resolve relative URLs against the page, skip non-web schemes and in-page anchors
  const internalLinks: LinkInfo[] = [];
  const externalLinks: LinkInfo[] = [];
  const noTextLinks: LinkInfo[] = [];
  $('a[href]').each((_, el) => {
    const raw = ($(el).attr('href') || '').trim();
    if (!raw || raw.startsWith('#') || /^(mailto|tel|javascript|data|sms):/i.test(raw)) return;
    let resolved: URL;
    try {
      resolved = new URL(raw, url);
    } catch {
      return;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
    const text = clean($(el).text());
    const accessibleName =
      text || clean($(el).attr('aria-label')) || clean($(el).attr('title')) || clean($(el).find('img[alt]').attr('alt'));
    const link = { url: resolved.toString(), text };
    if (resolved.hostname === url.hostname) internalLinks.push(link);
    else externalLinks.push(link);
    if (!accessibleName) noTextLinks.push(link);
  });

  const images: ImageInfo[] = $('img')
    .map((_, el) => {
      const $el = $(el);
      return {
        src: $el.attr('src') || $el.attr('data-src') || 'unknown',
        alt: $el.attr('alt') ?? null,
        hasSize: Boolean($el.attr('width') && $el.attr('height')),
      };
    })
    .get();

  // Accessibility basics: form fields need a label, buttons need a name
  const labelledIds = new Set(
    $('label[for]')
      .map((_, el) => $(el).attr('for'))
      .get(),
  );
  const unlabeledFields: string[] = [];
  $('input, select, textarea').each((_, el) => {
    const $el = $(el);
    const type = ($el.attr('type') || '').toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) return;
    const id = $el.attr('id');
    const labelled =
      (id && labelledIds.has(id)) ||
      $el.closest('label').length > 0 ||
      clean($el.attr('aria-label')) ||
      clean($el.attr('aria-labelledby')) ||
      clean($el.attr('title'));
    if (!labelled) unlabeledFields.push($el.attr('name') || id || el.tagName);
  });
  const emptyButtons = $('button, [role="button"]').filter((_, el) => {
    const $el = $(el);
    return !clean($el.text()) && !clean($el.attr('aria-label')) && !clean($el.attr('title')) && !clean($el.find('img[alt]').attr('alt'));
  }).length;

  // Visible text: drop non-content elements before counting words (words of 3+ letters, as before)
  // Parse the body separately so text can be counted without mutating the main document
  const $text = load($('body').length ? ($('body').html() ?? '') : html);
  $text('script, style, noscript, template, svg').remove();
  const wordCount = countWords(clean($text.root().text()));

  return {
    url,
    html,
    signals,
    rendered: signals.rendered === true,
    lang: clean($('html').attr('lang')),
    title: clean($('head title').first().text() || $('title').first().text()),
    metaDescription: meta('name', 'description'),
    h1: $('h1')
      .map((_, el) => clean($(el).text()))
      .get(),
    h2Count: $('h2').length,
    h3Count: $('h3').length,
    canonical: clean(
      $('link[rel]')
        .filter((_, el) => ($(el).attr('rel') || '').toLowerCase().split(/\s+/).includes('canonical'))
        .first()
        .attr('href'),
    ),
    favicon: pickFavicon($, url),
    viewport: meta('name', 'viewport'),
    robots: meta('name', 'robots'),
    schemaBlocks: schemaScripts.length,
    schemaTypes: [...new Set(schemaTypes)],
    og: {
      title: meta('property', 'og:title'),
      description: meta('property', 'og:description'),
      image: meta('property', 'og:image'),
      url: meta('property', 'og:url'),
    },
    twitter: { card: meta('name', 'twitter:card'), title: meta('name', 'twitter:title') },
    hasAnalytics: detectAnalytics(html),
    analyticsName: analyticsTool(html),
    internalLinks,
    externalLinks,
    noTextLinks,
    images,
    wordCount,
    unlabeledFields,
    emptyButtons,
  };
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;

/**
 * Words of visible text. Space-separated languages count words of 3+ letters (as before); Chinese, Japanese
 * and Korean have no spaces, so each word the segmenter finds counts.
 */
export function countWords(text: string): number {
  if (!segmenter || !CJK.test(text)) return text.split(' ').filter((w) => w.length > 2).length;
  let n = 0;
  for (const s of segmenter.segment(text)) {
    if (s.isWordLike && (CJK.test(s.segment) || s.segment.length > 2)) n++;
  }
  return n;
}

export { displayLength } from '@/lib/textWidth';
