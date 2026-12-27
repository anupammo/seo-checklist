import type { SEOCheck } from '@/lib/types';
import type { PageContext } from './context';

export function h1Check({ h1 }: PageContext): SEOCheck {
  const n = h1.length;
  return {
    id: 'h1-tag',
    category: 'Content',
    name: 'H1 Heading',
    status: n === 1 ? 'good' : n === 0 ? 'error' : 'warning',
    score: n === 1 ? 8 : n === 0 ? 0 : 4,
    maxScore: 8,
    message: n === 0 ? 'No H1 tag found' : n === 1 ? `H1: "${h1[0].substring(0, 50)}"` : `${n} H1 tags found (should have only 1)`,
    recommendation: n === 0 ? 'Add exactly one H1 tag' : n > 1 ? 'Use only one H1 tag per page' : 'Good - one H1 tag present',
  };
}

export function h2Check({ h2Count: n }: PageContext): SEOCheck {
  return {
    id: 'h2-tags',
    category: 'Content',
    name: 'H2 Headings',
    status: n >= 2 ? 'good' : n === 1 ? 'warning' : 'error',
    score: n >= 2 ? 6 : n === 1 ? 3 : 0,
    maxScore: 6,
    message: `${n} H2 heading(s) found`,
    recommendation: n < 2 ? 'Add multiple H2 headings to structure content' : 'Good heading structure',
  };
}

export function contentLengthCheck({ wordCount: w, rendered }: PageContext): SEOCheck {
  return {
    id: 'content-length',
    category: 'Content',
    name: 'Content Length',
    status: w >= 500 ? 'good' : w >= 300 ? 'warning' : 'error',
    score: w >= 500 ? 8 : w >= 300 ? 4 : 2,
    maxScore: 8,
    message: w < 50 ? (rendered ? `~${w} words on the page` : `~${w} words in the page's HTML`) : `~${w} words detected`,
    recommendation:
      w < 50
        ? rendered
          ? 'Almost no text on the page. Add the main content as text, not only images or video'
          : 'Almost no text in the HTML. If the page is built by JavaScript, search engines may see it like this too: put the main content in the HTML'
        : w < 500
          ? 'Add more content (aim for 500+ words)'
          : 'Content length is good',
  };
}

export function headingStructureCheck({ h1, h2Count, h3Count }: PageContext): SEOCheck {
  const ok = h1.length === 1 && h2Count > 0;
  return {
    id: 'heading-structure',
    category: 'Content',
    name: 'Heading Hierarchy',
    status: ok ? 'good' : 'warning',
    score: ok && h3Count > 0 ? 6 : ok ? 4 : 2,
    maxScore: 6,
    message: `Headings: H1×${h1.length}, H2×${h2Count}, H3×${h3Count}`,
    recommendation:
      h1.length !== 1
        ? 'Use exactly one H1, followed by H2 and H3 headings'
        : h2Count === 0
          ? 'Add H2 headings to structure content'
          : 'Good heading hierarchy',
  };
}

export const contentChecks = [h1Check, h2Check, contentLengthCheck, headingStructureCheck];
