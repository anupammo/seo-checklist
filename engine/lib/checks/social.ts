import type { SEOCheck } from '@/lib/types';
import type { PageContext } from './context';

export function schemaCheck({ schemaBlocks, schemaTypes }: PageContext): SEOCheck {
  return {
    id: 'schema-markup',
    category: 'Schema',
    name: 'Schema Markup',
    status: schemaBlocks > 0 ? 'good' : 'warning',
    score: schemaBlocks > 0 ? 8 : 2,
    maxScore: 8,
    message: schemaBlocks > 0 ? `Schema found: ${schemaTypes.join(', ') || 'unknown types'}` : 'No schema markup detected',
    recommendation: schemaBlocks === 0 ? 'Add JSON-LD schema markup for rich results' : 'Schema markup is present',
  };
}

export function openGraphCheck({ og }: PageContext): SEOCheck {
  return {
    id: 'og-tags',
    category: 'Social Media',
    name: 'Open Graph Tags',
    status: og.title && og.description && og.image ? 'good' : og.title ? 'warning' : 'error',
    score: (og.title ? 3 : 0) + (og.description ? 3 : 0) + (og.image ? 2 : 0),
    maxScore: 8,
    message: og.title ? `OG Title: "${og.title.substring(0, 40)}"` : 'No Open Graph tags found',
    recommendation: !og.title
      ? 'Add og:title, og:description, og:image tags'
      : !og.image
        ? 'Add og:image for better social sharing'
        : 'Open Graph tags are complete',
  };
}

export function twitterCardCheck({ twitter }: PageContext): SEOCheck {
  return {
    id: 'twitter-card',
    category: 'Social Media',
    name: 'Twitter Card',
    status: twitter.card ? 'good' : 'warning',
    score: twitter.card ? 6 : 2,
    maxScore: 6,
    message: twitter.card ? `Twitter Card: ${twitter.card}` : 'No Twitter Card tags found',
    recommendation: !twitter.card ? 'Add twitter:card and twitter:title meta tags' : 'Twitter Card is configured',
  };
}

export const schemaChecks = [schemaCheck];
export const socialChecks = [openGraphCheck, twitterCardCheck];
