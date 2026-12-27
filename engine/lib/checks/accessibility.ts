import type { SEOCheck } from '@/lib/types';
import type { PageContext } from './context';

/** Accessibility basics that also help SEO. Image alt text stays in the Images category. */

export function langCheck({ lang }: PageContext): SEOCheck {
  return {
    id: 'html-lang',
    category: 'Accessibility',
    name: 'Page Language',
    status: lang ? 'good' : 'warning',
    score: lang ? 4 : 1,
    maxScore: 4,
    message: lang ? `Language declared: "${lang}"` : 'No lang attribute on <html>',
    recommendation: lang ? 'Page language is declared' : 'Add the page language, e.g. <html lang="en">',
  };
}

export function formLabelCheck({ unlabeledFields }: PageContext): SEOCheck {
  const n = unlabeledFields.length;
  return {
    id: 'form-labels',
    category: 'Accessibility',
    name: 'Form Labels',
    status: n === 0 ? 'good' : n <= 2 ? 'warning' : 'error',
    score: n === 0 ? 4 : Math.max(0, 4 - n),
    maxScore: 4,
    message:
      n === 0 ? 'All form fields have labels' : `${n} form field(s) without a label${n <= 3 ? `: ${unlabeledFields.join(', ')}` : ''}`,
    recommendation: n === 0 ? 'Form fields are labelled' : 'Give every input a <label for="…"> or an aria-label',
  };
}

export function buttonNameCheck({ emptyButtons: n }: PageContext): SEOCheck {
  return {
    id: 'button-names',
    category: 'Accessibility',
    name: 'Button Names',
    status: n === 0 ? 'good' : 'warning',
    score: n === 0 ? 4 : Math.max(0, 4 - n),
    maxScore: 4,
    message: n === 0 ? 'All buttons have a readable name' : `${n} button(s) without text or aria-label`,
    recommendation: n === 0 ? 'Buttons are named' : 'Add visible text or an aria-label to icon-only buttons',
  };
}

export const accessibilityChecks = [langCheck, formLabelCheck, buttonNameCheck];
