import type { SEOAnalysis, SEOCheck } from '@/lib/types';
import { buildContext, type PageContext, type SiteSignals } from './context';
import { onPageChecks } from './onPage';
import { contentChecks } from './content';
import { imageChecks, missingAlt, missingSizes } from './images';
import { linkChecks } from './links';
import { technicalChecks } from './technical';
import { schemaChecks, socialChecks } from './social';
import { accessibilityChecks } from './accessibility';
import { aiSearchChecks } from './aiSearch';

export type { SiteSignals, PageContext };
export { buildContext, detectAnalytics } from './context';

/** Every check, grouped by category. Each is a pure function (PageContext) => SEOCheck. */
export const ALL_CHECKS: Array<(ctx: PageContext) => SEOCheck> = [
  ...onPageChecks,
  ...contentChecks,
  ...technicalChecks,
  ...linkChecks,
  ...imageChecks,
  ...socialChecks,
  ...schemaChecks,
  ...accessibilityChecks,
  ...aiSearchChecks,
];

export function runChecks(url: string, html: string, signals: SiteSignals = {}): SEOAnalysis {
  const ctx = buildContext(url, html, signals);
  const checks = ALL_CHECKS.map((check) => check(ctx));
  const total = checks.reduce((s, c) => s + c.score, 0);
  const max = checks.reduce((s, c) => s + c.maxScore, 0);
  const alt = missingAlt(ctx);
  const sizes = missingSizes(ctx);
  const encoded = encodeURIComponent(url);

  return {
    url,
    analyzedAt: new Date().toISOString(),
    overallScore: Math.round((total / max) * 100),
    pageTitle: ctx.title,
    favicon: ctx.favicon,
    metaDescription: ctx.metaDescription,
    checks,
    links: {
      internal: ctx.internalLinks.slice(0, 30),
      external: ctx.externalLinks.slice(0, 20),
      broken: [],
      noText: ctx.noTextLinks,
    },
    images: {
      total: ctx.images.length,
      missingAlt: alt.map((i) => ({ src: i.src, alt: '' })),
      missingSizes: sizes.map((i) => ({ src: i.src })),
      optimizationOpportunities: [
        ctx.images.length > 10 ? 'Consider lazy loading for images below the fold' : '',
        sizes.length > 0 ? 'Add width/height attributes to prevent Cumulative Layout Shift (CLS)' : '',
        alt.length > 0 ? 'Add descriptive alt text for accessibility and SEO' : '',
      ].filter(Boolean),
    },
    social: {
      ogTitle: ctx.og.title,
      ogDescription: ctx.og.description,
      ogImage: ctx.og.image,
      ogUrl: ctx.og.url,
      twitterCard: ctx.twitter.card,
      twitterTitle: ctx.twitter.title,
    },
    schema: { detected: ctx.schemaBlocks > 0, types: ctx.schemaTypes },
    performance: {
      pagespeedUrl: `https://pagespeed.web.dev/report?url=${encoded}`,
      richResultsUrl: `https://search.google.com/test/rich-results?url=${encoded}`,
      facebookDebugUrl: `https://developers.facebook.com/tools/debug/?q=${encoded}`,
      linkedinInspectorUrl: `https://www.linkedin.com/post-inspector/inspect/${encoded}`,
    },
  };
}
