import type { SEOCheck } from '@/lib/types';
import { displayLength, type PageContext } from './context';

export function titleCheck({ title }: PageContext): SEOCheck {
  // Google cuts titles at about 600 px (roughly 60–65 characters); short but clear titles are fine
  const len = displayLength(title);
  const ideal = len >= 30 && len <= 65;
  return {
    id: 'title-exists',
    category: 'On-Page SEO',
    name: 'Title Tag',
    status: title ? (ideal ? 'good' : 'warning') : 'error',
    score: title ? (ideal ? 10 : 6) : 0,
    maxScore: 10,
    message: title ? `Title: "${title}" (${title.length} chars)` : 'No title tag found',
    recommendation: !title
      ? 'Add a descriptive title tag'
      : len < 30
        ? 'Title is short: say what the page offers and add your brand (30-65 characters)'
        : len > 65
          ? 'Title may be cut off in Google: keep it under about 65 characters'
          : 'Title length is good',
  };
}

export function metaDescriptionCheck({ metaDescription: d }: PageContext): SEOCheck {
  const len = displayLength(d);
  const ideal = len >= 120 && len <= 160;
  return {
    id: 'meta-description',
    category: 'On-Page SEO',
    name: 'Meta Description',
    status: d ? (ideal ? 'good' : 'warning') : 'error',
    score: d ? (ideal ? 10 : 6) : 0,
    maxScore: 10,
    message: d ? `Description: "${d.substring(0, 80)}..." (${d.length} chars)` : 'No meta description found',
    recommendation: !d
      ? 'Add a meta description (120-160 chars)'
      : len < 120
        ? 'Description is too short (aim for 120-160 chars)'
        : len > 160
          ? 'Description is too long (aim for 120-160 chars)'
          : 'Meta description is optimal',
  };
}

export const onPageChecks = [titleCheck, metaDescriptionCheck];
