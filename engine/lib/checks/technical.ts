import type { SEOCheck } from '@/lib/types';
import type { PageContext } from './context';

export function viewportCheck({ viewport }: PageContext): SEOCheck {
  return {
    id: 'viewport',
    category: 'Technical SEO',
    name: 'Mobile Viewport',
    status: viewport ? 'good' : 'error',
    score: viewport ? 8 : 0,
    maxScore: 8,
    message: viewport ? `Viewport: "${viewport}"` : 'No viewport meta tag found',
    recommendation: !viewport
      ? 'Add <meta name="viewport" content="width=device-width, initial-scale=1">'
      : 'Mobile viewport is configured',
  };
}

export function canonicalCheck({ canonical }: PageContext): SEOCheck {
  return {
    id: 'canonical',
    category: 'Technical SEO',
    name: 'Canonical URL',
    status: canonical ? 'good' : 'warning',
    score: canonical ? 6 : 2,
    maxScore: 6,
    message: canonical ? `Canonical: ${canonical}` : 'No canonical URL found',
    recommendation: !canonical ? 'Add a canonical URL tag to prevent duplicate content issues' : 'Canonical URL is set',
  };
}

export function sslCheck({ url }: PageContext): SEOCheck {
  const https = url.protocol === 'https:';
  return {
    id: 'ssl',
    category: 'Technical SEO',
    name: 'SSL / HTTPS',
    status: https ? 'good' : 'error',
    score: https ? 8 : 0,
    maxScore: 8,
    message: https ? 'Site is using HTTPS' : 'Site is not using HTTPS',
    recommendation: !https ? 'Enable HTTPS/SSL on your website' : 'HTTPS is enabled',
  };
}

export function analyticsCheck({ hasAnalytics, analyticsName }: PageContext): SEOCheck {
  return {
    id: 'google-analytics',
    // Not a ranking factor, and often invisible (tag managers, cookie consent), so it never counts towards the score.
    category: 'Setup',
    name: 'Analytics',
    status: hasAnalytics ? 'good' : 'info',
    score: 0,
    maxScore: 0,
    message: hasAnalytics
      ? `${analyticsName ?? 'Analytics'} detected`
      : "No analytics found in the page's HTML. This doesn't change your score",
    recommendation: !hasAnalytics
      ? 'Install an analytics tool (e.g. Google Analytics, Plausible or PostHog) to see which pages bring visitors. Loaded by a tag manager or after cookie consent? Then ignore this'
      : 'Analytics tracking is installed',
  };
}

export function robotsMetaCheck({ robots }: PageContext): SEOCheck {
  const noindex = robots.toLowerCase().includes('noindex');
  return {
    id: 'robots-meta',
    category: 'Technical SEO',
    name: 'Robots Directive',
    status: noindex ? 'error' : 'good',
    score: noindex ? 0 : 6,
    maxScore: 6,
    message: robots ? `Robots: "${robots}"` : 'No robots meta tag (default: index, follow)',
    recommendation: noindex ? 'Remove noindex directive to allow search engines to index this page' : 'Page is indexable',
  };
}

export function urlStructureCheck({ url }: PageContext): SEOCheck {
  const clean = !url.pathname.includes('?') && url.pathname.length < 100;
  return {
    id: 'url-structure',
    category: 'Technical SEO',
    name: 'URL Structure',
    status: clean ? 'good' : 'warning',
    score: clean ? 4 : 2,
    maxScore: 4,
    message: `URL: ${url.toString()}`,
    recommendation: !clean ? 'Use clean, descriptive URLs without excessive parameters' : 'URL structure is clean',
  };
}

export function sitemapCheck({ signals }: PageContext): SEOCheck {
  const robotsSitemap = /^\s*sitemap\s*:/im.test(signals.robotsTxt ?? '');
  const found = Boolean(signals.sitemapFound) || robotsSitemap;
  return {
    id: 'sitemap',
    category: 'Technical SEO',
    name: 'Sitemap',
    status: found ? 'good' : 'warning',
    score: found ? 4 : 1,
    maxScore: 4,
    message: signals.sitemapFound
      ? 'sitemap.xml found'
      : robotsSitemap
        ? 'Sitemap listed in robots.txt'
        : 'No sitemap.xml found and none listed in robots.txt',
    recommendation: !found
      ? 'Create a sitemap.xml, list it in robots.txt and submit it in Google Search Console'
      : 'Sitemap is available to search engines',
  };
}

export const technicalChecks = [viewportCheck, canonicalCheck, sslCheck, analyticsCheck, robotsMetaCheck, urlStructureCheck, sitemapCheck];
