import type { SEOAnalysis } from './types';

export type Impact = 'High' | 'Medium' | 'Low';

export interface CheckGuide {
  /** Plain-language reason, for people who are not SEO specialists. */
  why: string;
  impact: Impact;
  /** Copy-paste starting point, filled in with the audited page's own details. */
  code?: (a: SEOAnalysis) => { lang: 'html' | 'text' | 'xml'; snippet: string };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const host = (a: SEOAnalysis) => {
  try {
    return new URL(a.url).hostname.replace(/^www\./, '');
  } catch {
    return 'example.com';
  }
};
const origin = (a: SEOAnalysis) => {
  try {
    return new URL(a.url).origin;
  } catch {
    return 'https://example.com';
  }
};
const titleOr = (a: SEOAnalysis) => a.pageTitle || `Your main topic | ${host(a)}`;

export const CHECK_GUIDES: Record<string, CheckGuide> = {
  'title-exists': {
    why: 'The title is the blue headline people click in Google results. A clear title of about 30–65 characters tells searchers and Google what the page is about.',
    impact: 'High',
    code: (a) => ({ lang: 'html', snippet: `<title>${esc(titleOr(a).slice(0, 65))}</title>` }),
  },
  'meta-description': {
    why: 'The description is the grey text under your result. A good one (120–160 characters) does not change rankings directly but makes more people click.',
    impact: 'High',
    code: (a) => ({
      lang: 'html',
      snippet: `<meta name="description" content="${esc(a.metaDescription || `Describe what visitors get on this page and why it is the best answer — in 120 to 160 characters.`)}">`,
    }),
  },
  'h1-tag': {
    why: 'One H1 heading states the main topic of the page for readers, screen readers and search engines.',
    impact: 'High',
    code: (a) => ({ lang: 'html', snippet: `<h1>${esc((a.pageTitle || 'Main topic of this page').split(/[|–-]/)[0].trim())}</h1>` }),
  },
  'h2-tags': {
    why: 'Subheadings break the page into scannable sections and help Google understand the sub-topics you cover.',
    impact: 'Medium',
    code: () => ({
      lang: 'html',
      snippet: '<h2>What is it?</h2>\n<p>…</p>\n<h2>How it works</h2>\n<p>…</p>\n<h2>Pricing and FAQs</h2>\n<p>…</p>',
    }),
  },
  'content-length': {
    why: 'Thin pages rarely rank. Pages that fully answer the visitor’s question — usually 500+ useful words — tend to perform better.',
    impact: 'Medium',
  },
  'heading-structure': {
    why: 'A logical H1 → H2 → H3 outline makes long pages easier to read and helps assistive technology navigate.',
    impact: 'Low',
  },
  'images-alt': {
    why: 'Alt text describes images for blind visitors and for Google Images. Missing alt text is an accessibility failure and a lost ranking opportunity. Purely decorative images should have an empty alt="" so screen readers skip them.',
    impact: 'Medium',
    code: () => ({
      lang: 'html',
      snippet:
        '<img src="/images/product.jpg" alt="Brown leather bifold wallet, open, showing six card slots" width="800" height="600">\n<!-- Decorative only: empty alt -->\n<img src="/images/divider.svg" alt="" width="600" height="8">',
    }),
  },
  'image-sizes': {
    why: 'Without width and height the page jumps while images load (layout shift), which hurts Core Web Vitals and annoys visitors.',
    impact: 'Low',
    code: () => ({ lang: 'html', snippet: '<img src="/images/hero.jpg" alt="…" width="1200" height="630" loading="lazy">' }),
  },
  'internal-links': {
    why: 'Links to your other pages help visitors keep exploring and help Google discover and rank them.',
    impact: 'Medium',
    code: (a) => ({ lang: 'html', snippet: `<a href="${origin(a)}/services">See our services</a>` }),
  },
  'external-links': {
    why: 'Linking to trustworthy sources supports your claims and shows the page is well researched.',
    impact: 'Low',
  },
  'link-text': {
    why: 'Links need readable text (or an aria-label on icon links) so screen-reader users and search engines know where they go.',
    impact: 'Low',
    code: () => ({ lang: 'html', snippet: '<a href="/contact" aria-label="Contact us">\n  <svg aria-hidden="true">…</svg>\n</a>' }),
  },
  viewport: {
    why: 'Without a viewport tag phones show a zoomed-out desktop page. Google ranks the mobile version of your site.',
    impact: 'High',
    code: () => ({ lang: 'html', snippet: '<meta name="viewport" content="width=device-width, initial-scale=1">' }),
  },
  canonical: {
    why: 'A canonical tag tells Google which URL is the original when the same content is reachable at several addresses, so ranking signals are not split.',
    impact: 'Medium',
    code: (a) => ({ lang: 'html', snippet: `<link rel="canonical" href="${esc(a.url)}">` }),
  },
  ssl: {
    why: 'Browsers mark plain http pages as “Not secure” and Google prefers HTTPS. Most hosts offer free certificates.',
    impact: 'High',
  },
  'schema-markup': {
    why: 'Structured data (JSON-LD) helps Google show rich results such as ratings, FAQs, prices and your logo.',
    impact: 'Medium',
    code: (a) => ({
      lang: 'html',
      snippet: `<script type="application/ld+json">\n${JSON.stringify(
        {
          '@context': 'https://schema.org',
          '@type': 'Organization',
          name: (a.pageTitle || host(a)).split(/[|–-]/).pop()?.trim() || host(a),
          url: origin(a),
          logo: `${origin(a)}/logo.png`,
        },
        null,
        2,
      )}\n</script>`,
    }),
  },
  'og-tags': {
    why: 'Open Graph tags control the title, text and picture shown when the page is shared on WhatsApp, Facebook and LinkedIn.',
    impact: 'Medium',
    code: (a) => ({
      lang: 'html',
      snippet: [
        `<meta property="og:title" content="${esc(a.social.ogTitle || titleOr(a))}">`,
        `<meta property="og:description" content="${esc(a.social.ogDescription || a.metaDescription || 'Short summary of the page')}">`,
        `<meta property="og:image" content="${esc(a.social.ogImage || `${origin(a)}/og-image.jpg`)}">`,
        `<meta property="og:url" content="${esc(a.url)}">`,
        '<meta property="og:type" content="website">',
      ].join('\n'),
    }),
  },
  'twitter-card': {
    why: 'Twitter/X card tags make links shared on X show a large preview instead of a bare URL.',
    impact: 'Low',
    code: (a) => ({
      lang: 'html',
      snippet: `<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="${esc(a.social.ogTitle || titleOr(a))}">`,
    }),
  },
  'google-analytics': {
    why: 'Without analytics you cannot see which pages bring visitors or whether your fixes are working.',
    impact: 'Low',
    code: () => ({
      lang: 'html',
      snippet:
        "<!-- Replace G-XXXXXXX with your Google Analytics 4 measurement ID -->\n<script async src=\"https://www.googletagmanager.com/gtag/js?id=G-XXXXXXX\"></script>\n<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('js', new Date());\n  gtag('config', 'G-XXXXXXX');\n</script>",
    }),
  },
  'robots-meta': {
    why: 'A “noindex” robots tag tells Google to drop the page from search results entirely. Only use it on pages you want hidden.',
    impact: 'High',
    code: () => ({
      lang: 'html',
      snippet: '<!-- Remove the noindex tag, or allow indexing explicitly: -->\n<meta name="robots" content="index, follow">',
    }),
  },
  'url-structure': {
    why: 'Short, readable URLs are easier to share and give searchers a hint of what the page contains.',
    impact: 'Low',
  },
  'html-lang': {
    why: 'The lang attribute tells screen readers how to pronounce the text and helps search engines serve the page to the right audience.',
    impact: 'Low',
    code: () => ({ lang: 'html', snippet: '<html lang="en">' }),
  },
  'form-labels': {
    why: 'Fields without labels cannot be filled in by screen-reader users and are an accessibility failure (WCAG 1.3.1 / 4.1.2). Labels also make forms easier for everyone.',
    impact: 'Medium',
    code: () => ({
      lang: 'html',
      snippet: '<label for="email">Email address</label>\n<input id="email" name="email" type="email" autocomplete="email">',
    }),
  },
  'button-names': {
    why: 'Icon-only buttons are announced as just “button” to screen-reader users, so they cannot tell what the button does.',
    impact: 'Low',
    code: () => ({ lang: 'html', snippet: '<button type="button" aria-label="Open menu">\n  <svg aria-hidden="true">…</svg>\n</button>' }),
  },
  sitemap: {
    why: 'A sitemap lists every page you want found, so Google discovers new and updated content faster.',
    impact: 'Medium',
    code: (a) => ({
      lang: 'text',
      snippet: `# robots.txt at ${origin(a)}/robots.txt\nUser-agent: *\nAllow: /\n\nSitemap: ${origin(a)}/sitemap.xml`,
    }),
  },
  'ai-crawlers': {
    why: 'More people now ask ChatGPT, Perplexity or Claude instead of searching. Those tools can only quote and link to your pages if robots.txt lets their search crawlers read them.',
    impact: 'Medium',
    code: (a) => ({
      lang: 'text',
      snippet: `# robots.txt at ${origin(a)}/robots.txt\n# Let AI search tools read and cite your pages\nUser-agent: OAI-SearchBot\nUser-agent: ChatGPT-User\nUser-agent: PerplexityBot\nUser-agent: Claude-SearchBot\nAllow: /\n\n# Optional: opt out of AI training only\nUser-agent: GPTBot\nUser-agent: Google-Extended\nDisallow: /`,
    }),
  },
  'llms-txt': {
    why: 'llms.txt is a new, optional file that points AI tools to your most useful pages in plain Markdown. Google does not use it, so it never changes your score, but it is cheap to add.',
    impact: 'Low',
    code: (a) => ({
      lang: 'text',
      snippet: `# ${a.pageTitle || host(a)}\n\n> One sentence on what ${host(a)} offers.\n\n## Key pages\n- [Home](${origin(a)}/): what we do\n- [Pricing](${origin(a)}/pricing): plans and prices\n- [Help](${origin(a)}/help): answers to common questions`,
    }),
  },
};

export function guideFor(id: string): CheckGuide | undefined {
  return CHECK_GUIDES[id];
}
