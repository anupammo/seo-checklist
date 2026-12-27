import type { LinkResult } from './linkCheck';
import type { CoreWebVitals, Strategy } from './pagespeed';

export interface Website {
  id: string;
  url: string;
  name: string;
  addedAt: string;
  lastAnalyzed?: string;
  lastScore?: number;
  /** Score after each audit, oldest first (kept on this device, last 30). */
  history?: Array<{ at: string; score: number }>;
  /** Site icon found by the last audit (shown on the dashboard card) */
  favicon?: string;
  /** The site's id in the signed-in account, once synced (src/lib/cloudSync.ts). */
  cloudId?: string;
  /** Demo site added from the Quick Tour; uses bundled data and is never re-audited. */
  sample?: boolean;
}

export interface SEOCheck {
  id: string;
  category: string;
  name: string;
  status: 'good' | 'warning' | 'error' | 'info';
  score: number;
  maxScore: number;
  message: string;
  recommendation?: string;
  details?: string;
}

export interface SEOAnalysis {
  url: string;
  analyzedAt: string;
  overallScore: number;
  pageTitle?: string;
  /** The site's icon (apple-touch-icon, declared icon or /favicon.ico) */
  favicon?: string;
  metaDescription?: string;
  checks: SEOCheck[];
  links: {
    internal: Array<{ url: string; text: string; status?: number }>;
    external: Array<{ url: string; text: string }>;
    broken: Array<{ url: string; text: string }>;
    noText: Array<{ url: string; text: string }>;
  };
  images: {
    total: number;
    missingAlt: Array<{ src: string; alt: string }>;
    missingSizes: Array<{ src: string }>;
    optimizationOpportunities: string[];
  };
  social: {
    ogTitle?: string;
    ogDescription?: string;
    ogImage?: string;
    ogUrl?: string;
    twitterCard?: string;
    twitterTitle?: string;
  };
  schema: {
    detected: boolean;
    types: string[];
  };
  /** Address the user asked for, when it redirected to `url` */
  requestedUrl?: string;
  /** Each redirect hop, in order, ending at `url` */
  redirects?: string[];
  /** Result of "Check links" (run on demand from the Links tab) */
  linkCheck?: { checkedAt: string; results: LinkResult[] };
  /** Core Web Vitals from PageSpeed Insights (run on demand from the Speed tab) */
  vitals?: Partial<Record<Strategy, CoreWebVitals>>;
  performance: {
    pagespeedUrl: string;
    richResultsUrl: string;
    facebookDebugUrl: string;
    linkedinInspectorUrl: string;
  };
}
