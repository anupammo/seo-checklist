import type { SEOCheck } from '@/lib/types';
import type { PageContext } from './context';

export function internalLinksCheck({ internalLinks }: PageContext): SEOCheck {
  const n = internalLinks.length;
  return {
    id: 'internal-links',
    category: 'Links',
    name: 'Internal Links',
    status: n >= 3 ? 'good' : n >= 1 ? 'warning' : 'error',
    score: n >= 3 ? 6 : n >= 1 ? 3 : 0,
    maxScore: 6,
    message: `${n} internal link(s) found`,
    recommendation: n < 3 ? 'Add more internal links to improve navigation' : 'Good internal linking',
  };
}

export function externalLinksCheck({ externalLinks }: PageContext): SEOCheck {
  const n = externalLinks.length;
  return {
    id: 'external-links',
    category: 'Links',
    name: 'External Links',
    status: n > 0 ? 'good' : 'warning',
    score: n > 0 ? 4 : 2,
    maxScore: 4,
    message: `${n} external link(s) found`,
    recommendation: n === 0 ? 'Consider adding relevant external links' : 'External links present',
  };
}

export function linkTextCheck({ noTextLinks }: PageContext): SEOCheck {
  const n = noTextLinks.length;
  return {
    id: 'link-text',
    category: 'Links',
    name: 'Discernible Link Text',
    status: n === 0 ? 'good' : 'warning',
    score: n === 0 ? 4 : Math.max(0, 4 - n),
    maxScore: 4,
    message: n === 0 ? 'All links have descriptive text' : `${n} link(s) missing text`,
    recommendation: n > 0 ? 'Add descriptive text to all links' : 'Good link accessibility',
  };
}

export const linkChecks = [internalLinksCheck, externalLinksCheck, linkTextCheck];
