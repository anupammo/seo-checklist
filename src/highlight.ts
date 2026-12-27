/**
 * "Show on page": marks the problems the checks found, on the checked page itself.
 * Runs inside the checked tab (chrome.scripting.executeScript), so, like collect.ts, it must be self-contained:
 * Chrome serialises the function and nothing from the module scope comes along.
 *
 * It finds problems in the live DOM with the same rules as the check engine (engine/lib/checks/context.ts):
 * - images with no alt attribute (alt="" is a decorative image and is fine),
 * - links with no text, aria-label, title or image alt (only http(s) links, as the engine counts them),
 * - heading problems: no H1, more than one H1, no H2, and skipped levels (an H4 straight after an H2).
 *
 * Outlines come from a class (styles in HIGHLIGHT_CSS, inserted with chrome.scripting.insertCSS, so the page's
 * Content-Security-Policy can't block them and outlines never change layout). Labels sit in one overlay element
 * positioned over the page, built with textContent only: page text is never parsed as HTML.
 * Everything is removed by clearHighlights (or a reload); nothing is saved or sent.
 */
export type HighlightKind = 'alt' | 'link' | 'heading';

export interface HighlightResult {
  alt: number;
  link: number;
  heading: number;
  /** Notes for the whole page, e.g. "No H1 on this page". */
  page: string[];
  /** For a scroll request: true when an element of that kind was scrolled into view. */
  scrolled: boolean;
}

export function highlightPage(focus: HighlightKind | null): HighlightResult {
  const P = 'seo-guru-hl-';
  const state = window as unknown as { [k: string]: (() => void) | undefined };
  // Start clean, so a second run never doubles the marks.
  state[`${P}cleanup`]?.();

  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const COLORS: Record<HighlightKind, string> = { alt: '#c81e1e', link: '#9a3412', heading: '#5b21b6' };
  const marks: Array<{ el: Element; kind: HighlightKind; text: string }> = [];
  const page: string[] = [];

  // Images with no alt attribute (engine: alt === null).
  const imgs = [...document.querySelectorAll('img')].filter((img) => img.getAttribute('alt') === null);
  imgs.forEach((el) => marks.push({ el, kind: 'alt', text: 'No alt text' }));

  // Links with no accessible name (engine: a[href], skip #, mailto/tel/javascript/data/sms, http(s) only).
  for (const a of document.querySelectorAll('a[href]')) {
    const raw = (a.getAttribute('href') || '').trim();
    if (!raw || raw.startsWith('#') || /^(mailto|tel|javascript|data|sms):/i.test(raw)) continue;
    let u: URL;
    try {
      u = new URL(raw, location.href);
    } catch {
      continue;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
    const name =
      clean(a.textContent) || clean(a.getAttribute('aria-label')) || clean(a.getAttribute('title')) || clean(a.querySelector('img[alt]')?.getAttribute('alt'));
    if (!name) marks.push({ el: a, kind: 'link', text: 'Link has no text' });
  }

  // Headings in page order.
  const heads = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')];
  const h1s = heads.filter((h) => h.tagName === 'H1');
  if (h1s.length === 0) page.push('No H1 on this page');
  if (!heads.some((h) => h.tagName === 'H2')) page.push('No H2 headings on this page');
  if (h1s.length > 1) h1s.forEach((el, i) => marks.push({ el, kind: 'heading', text: `H1 ${i + 1} of ${h1s.length}: use one H1` }));
  let prev = 0;
  for (const h of heads) {
    const level = Number(h.tagName[1]);
    if (prev && level > prev + 1) {
      const skipped = Array.from({ length: level - prev - 1 }, (_, i) => `H${prev + i + 1}`).join(', ');
      marks.push({ el: h, kind: 'heading', text: `H${level} after H${prev}: skips ${skipped}` });
    }
    prev = level;
  }

  // Overlay for labels: one element at the top of the document, ignored by the mouse.
  const root = document.createElement('div');
  root.className = `${P}root`;
  root.setAttribute('aria-hidden', 'true');
  const imp = (el: HTMLElement, styles: Record<string, string>) => {
    for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v, 'important');
  };
  imp(root, { position: 'absolute', top: '0', left: '0', width: '0', height: '0', margin: '0', padding: '0', border: '0', 'z-index': '2147483647', 'pointer-events': 'none', display: 'block' });
  const labelStyle = (bg: string) => ({
    position: 'absolute', display: 'block', margin: '0', padding: '2px 6px', 'border-radius': '4px', border: '1px solid #fff',
    background: bg, color: '#fff', font: '700 12px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    'letter-spacing': 'normal', 'text-transform': 'none', 'text-align': 'left', 'white-space': 'nowrap',
    'box-shadow': '0 1px 3px rgba(0,0,0,.45)', 'max-width': 'none', width: 'auto', height: 'auto', opacity: '1',
  });

  const labels: Array<{ label: HTMLElement; el: Element }> = [];
  for (const m of marks) {
    m.el.classList.add(`${P}mark`, `${P}${m.kind}`);
    const label = document.createElement('span');
    label.className = `${P}label`;
    label.textContent = `SEO Guru · ${m.text}`; // our own text only, never page text
    imp(label, labelStyle(COLORS[m.kind]));
    root.append(label);
    labels.push({ label, el: m.el });
  }
  if (page.length) {
    const banner = document.createElement('span');
    banner.className = `${P}label ${P}banner`;
    banner.textContent = `SEO Guru · ${page.join(' · ')}`;
    imp(banner, { ...labelStyle(COLORS.heading), position: 'fixed', top: '8px', right: '8px', left: 'auto' });
    root.append(banner);
  }

  const place = () => {
    const sx = window.scrollX;
    const sy = window.scrollY;
    for (const { label, el } of labels) {
      const r = el.getBoundingClientRect();
      const hidden = r.width === 0 && r.height === 0;
      label.style.setProperty('display', hidden ? 'none' : 'block', 'important');
      if (hidden) continue;
      const above = r.top + sy - 22; // just above the element, or just inside it at the very top of the page
      label.style.setProperty('top', `${above >= 0 ? above : r.top + sy + 2}px`, 'important');
      label.style.setProperty('left', `${Math.max(0, r.left + sx)}px`, 'important');
    }
  };
  document.documentElement.append(root);
  place();
  let frame = 0;
  const onMove = () => {
    if (!frame) frame = requestAnimationFrame(() => ((frame = 0), place()));
  };
  window.addEventListener('resize', onMove);
  window.addEventListener('scroll', onMove, true);
  const timer = setInterval(place, 1000); // late-loading images and layout changes

  state[`${P}cleanup`] = () => {
    clearInterval(timer);
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener('resize', onMove);
    window.removeEventListener('scroll', onMove, true);
    root.remove();
    for (const el of document.querySelectorAll(`.${P}mark`)) el.classList.remove(`${P}mark`, `${P}alt`, `${P}link`, `${P}heading`);
    state[`${P}cleanup`] = undefined;
  };

  let scrolled = false;
  if (focus) {
    const target = marks.find((m) => {
      if (m.kind !== focus) return false;
      const r = m.el.getBoundingClientRect();
      return r.width > 0 || r.height > 0;
    });
    if (target) {
      target.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      scrolled = true;
    } else if (focus === 'heading' && page.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      scrolled = true;
    }
  }
  return { alt: imgs.length, link: marks.filter((m) => m.kind === 'link').length, heading: marks.filter((m) => m.kind === 'heading').length, page, scrolled };
}

/** Removes every mark and label highlightPage added. Self-contained, like highlightPage. */
export function clearHighlights() {
  const P = 'seo-guru-hl-';
  const state = window as unknown as { [k: string]: (() => void) | undefined };
  state[`${P}cleanup`]?.();
  // In case the cleanup function is gone (e.g. a different extension world), remove by class.
  document.querySelectorAll(`.${P}root`).forEach((el) => el.remove());
  for (const el of document.querySelectorAll(`.${P}mark`)) el.classList.remove(`${P}mark`, `${P}alt`, `${P}link`, `${P}heading`);
  return true;
}

/** Outline styles, inserted as a user stylesheet so the page's own CSS (even !important) can't hide them. */
export const HIGHLIGHT_CSS = `
.seo-guru-hl-mark { outline-style: solid !important; outline-width: 3px !important; outline-offset: 2px !important; box-shadow: 0 0 0 5px #fff !important; }
.seo-guru-hl-alt { outline-color: #c81e1e !important; }
.seo-guru-hl-link { outline-color: #9a3412 !important; outline-style: dashed !important; }
.seo-guru-hl-heading { outline-color: #5b21b6 !important; }
`;
