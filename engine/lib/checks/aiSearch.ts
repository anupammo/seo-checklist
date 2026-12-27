import type { SEOCheck } from '@/lib/types';
import type { PageContext } from './context';

/** Crawlers that fetch pages to answer questions in AI search and chat. Blocking these hides the site from those answers. */
export const AI_SEARCH_BOTS = ['OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot'] as const;
/** Crawlers that only collect training data. Blocking them is a fair choice and does not hide the site from search. */
export const AI_TRAINING_BOTS = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot'] as const;

export interface Group {
  agents: string[];
  rules: Array<{ allow: boolean; path: string }>;
}

/** Splits robots.txt into user-agent groups (RFC 9309: consecutive User-agent lines share the rules that follow). */
export function parseRobots(txt: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && current) {
      current.rules.push({ allow: key === 'allow', path: value });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

/** Groups that apply to `bot`: its own (by product token, any case), else the `*` group. */
function groupsFor(groups: Group[], bot: string): Group[] {
  const name = bot.toLowerCase();
  const own = groups.filter((g) => g.agents.includes(name));
  return own.length ? own : groups.filter((g) => g.agents.includes('*'));
}

/** Does a robots.txt path pattern (with `*` and a trailing `$`) match the path? Returns the match length or -1. */
function matchLength(pattern: string, path: string): number {
  if (!pattern) return -1;
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp(
    `^${body
      .split('*')
      .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}${anchored ? '$' : ''}`,
  );
  return re.test(path) ? pattern.length : -1;
}

/**
 * RFC 9309: the most specific (longest) matching rule wins; on a tie, Allow wins. No matching rule means allowed.
 * `path` should start with "/" and may include a query string.
 */
export function isAllowed(groups: Group[], bot: string, path = '/'): { allowed: boolean; rule?: string } {
  let best: { allow: boolean; path: string; len: number } | null = null;
  for (const r of groupsFor(groups, bot).flatMap((g) => g.rules)) {
    const len = matchLength(r.path, path);
    if (len < 0) continue;
    if (!best || len > best.len || (len === best.len && r.allow && !best.allow)) best = { ...r, len };
  }
  if (!best) return { allowed: true };
  return { allowed: best.allow, rule: `${best.allow ? 'Allow' : 'Disallow'}: ${best.path}` };
}

/** True when robots.txt stops `bot` from crawling the home page (and so, in practice, the site). */
export function blocksWholeSite(groups: Group[], bot: string): boolean {
  return !isAllowed(groups, bot, '/').allowed;
}

export function aiCrawlersCheck({ signals }: PageContext): SEOCheck {
  const groups = parseRobots(signals.robotsTxt ?? '');
  const blockedSearch = AI_SEARCH_BOTS.filter((b) => blocksWholeSite(groups, b));
  const blockedTraining = AI_TRAINING_BOTS.filter((b) => blocksWholeSite(groups, b));
  const ok = blockedSearch.length === 0;
  const training = blockedTraining.length
    ? ` Training-only crawlers blocked: ${blockedTraining.join(', ')} (your choice; this does not hide you from AI answers).`
    : '';
  return {
    id: 'ai-crawlers',
    category: 'AI Search',
    name: 'AI Search Crawlers',
    status: ok ? 'good' : 'warning',
    score: ok ? 4 : 1,
    maxScore: 4,
    message: ok
      ? `robots.txt lets AI search crawlers in (ChatGPT, Perplexity, Claude).${training}`
      : `robots.txt blocks ${blockedSearch.join(', ')}, so this site cannot be quoted in those AI answers.${training}`,
    recommendation: ok
      ? 'AI search tools can read and cite this site'
      : `Allow ${blockedSearch.join(', ')} in robots.txt if you want to appear in AI search answers`,
  };
}

export function llmsTxtCheck({ signals }: PageContext): SEOCheck {
  const found = Boolean(signals.llmsTxtFound);
  return {
    id: 'llms-txt',
    category: 'AI Search',
    name: 'llms.txt',
    status: found ? 'good' : 'info',
    score: 0,
    maxScore: 0,
    message: found ? '/llms.txt found' : 'No /llms.txt (optional, does not change the score)',
    recommendation: found
      ? 'AI tools have a short guide to your most useful pages'
      : 'Optional: add /llms.txt, a short Markdown list of your key pages, for AI tools that read it',
  };
}

export const aiSearchChecks = [aiCrawlersCheck, llmsTxtCheck];
