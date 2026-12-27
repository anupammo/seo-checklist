import type { SEOAnalysis, SEOCheck } from './types';

export type GradeClass = 'grade-good' | 'grade-info' | 'grade-warn' | 'grade-bad' | 'grade-none';

/** One scale used everywhere (dashboard, report, PDF) so colours and labels always agree. */
export function grade(score: number | undefined): { cls: GradeClass; label: string } {
  if (score === undefined || Number.isNaN(score)) return { cls: 'grade-none', label: 'Not audited' };
  if (score >= 80) return { cls: 'grade-good', label: 'Excellent' };
  if (score >= 60) return { cls: 'grade-info', label: 'Good' };
  if (score >= 40) return { cls: 'grade-warn', label: 'Needs work' };
  return { cls: 'grade-bad', label: 'Poor' };
}

export function statusGrade(status: SEOCheck['status']): GradeClass {
  return status === 'good' ? 'grade-good' : status === 'warning' ? 'grade-warn' : status === 'error' ? 'grade-bad' : 'grade-info';
}

export const CATEGORIES = [
  'On-Page SEO',
  'Content',
  'Technical SEO',
  'Links',
  'Images',
  'Social Media',
  'Schema',
  'Accessibility',
  'AI Search',
  // Useful to know, but worth no points (e.g. analytics)
  'Setup',
] as const;

export function categoryScores(analysis: SEOAnalysis) {
  return CATEGORIES.map((name) => {
    const checks = analysis.checks.filter((c) => c.category === name);
    if (!checks.length) return null;
    if (checks.every((c) => c.maxScore === 0)) return null; // e.g. Setup: shown in the list, not scored
    const got = checks.reduce((s, c) => s + c.score, 0);
    const max = checks.reduce((s, c) => s + c.maxScore, 0);
    return { name, score: Math.round((got / max) * 100), checks };
  }).filter((c): c is NonNullable<typeof c> => c !== null);
}

export function counts(checks: SEOCheck[]) {
  return {
    good: checks.filter((c) => c.status === 'good').length,
    warning: checks.filter((c) => c.status === 'warning').length,
    error: checks.filter((c) => c.status === 'error').length,
  };
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function timeAgo(iso: string | undefined, now = Date.now()): string {
  if (!iso) return 'Never audited';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'Just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

export interface CheckChange {
  id: string;
  name: string;
  from: SEOCheck['status'] | 'new';
  to: SEOCheck['status'];
  points: number;
}

/** "Why did my score change?": which checks moved between two audits, biggest effect first. */
export function diffReports(previous: SEOAnalysis, current: SEOAnalysis) {
  const before = new Map(previous.checks.map((c) => [c.id, c]));
  const changes: CheckChange[] = [];
  for (const c of current.checks) {
    const p = before.get(c.id);
    if (!p) {
      changes.push({ id: c.id, name: c.name, from: 'new', to: c.status, points: 0 });
    } else if (p.score !== c.score || p.status !== c.status) {
      changes.push({ id: c.id, name: c.name, from: p.status, to: c.status, points: c.score - p.score });
    }
  }
  const byImpact = (a: CheckChange, b: CheckChange) => Math.abs(b.points) - Math.abs(a.points);
  return {
    delta: current.overallScore - previous.overallScore,
    improved: changes.filter((c) => c.points > 0).sort(byImpact),
    worsened: changes.filter((c) => c.points < 0).sort(byImpact),
    added: changes.filter((c) => c.from === 'new'),
  };
}
