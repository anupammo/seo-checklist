// Connecting SEO Checklist to an SEO Guru account and saving checks to it (SEO Guru handoff 11, I1.4).
// OAuth 2.1 with PKCE through chrome.identity.launchWebAuthFlow: the person approves on seoguru.anupammondal.in/connect,
// the extension gets a 1-hour access token and a 90-day refresh token (rotated on every use). Tokens are kept in
// chrome.storage.local, which only this extension can read. Nothing is sent to SEO Guru until the person connects
// and presses "Save to my account".

export const API = 'https://seoguru.anupammondal.in';
const CLIENT_ID = 'chrome';
const KEY = 'seoGuruAccount';

export interface Account {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string | null;
  workspace: string | null;
}

export class AccountError extends Error {}

/** Only Chrome and Edge can connect for now: SEO Guru accepts their identity redirect address (…chromiumapp.org). */
export function canConnect(): boolean {
  try {
    return typeof chrome.identity?.launchWebAuthFlow === 'function' && new URL(chrome.identity.getRedirectURL()).host.endsWith('.chromiumapp.org');
  } catch {
    return false;
  }
}

export async function readAccount(): Promise<Account | null> {
  const got = await chrome.storage.local.get(KEY);
  const a = got[KEY] as Account | undefined;
  return a && typeof a.accessToken === 'string' ? a : null;
}

const writeAccount = (a: Account) => chrome.storage.local.set({ [KEY]: a });
const clearAccount = () => chrome.storage.local.remove(KEY);

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function pkce() {
  const verifier = randomString(32);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return { verifier, challenge: b64url(digest) };
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const errorText = (d: Record<string, unknown>, fallback: string) =>
  typeof d.error_description === 'string' ? d.error_description : typeof d.error === 'string' ? d.error : fallback;

async function tokenRequest(params: Record<string, string>): Promise<Pick<Account, 'accessToken' | 'refreshToken' | 'expiresAt'>> {
  let res: Response;
  try {
    res = await fetch(`${API}/api/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, ...params }).toString(),
    });
  } catch {
    throw new AccountError('Couldn’t reach SEO Guru. Check your connection and try again.');
  }
  const d = await readJson(res);
  if (!res.ok || typeof d.access_token !== 'string' || typeof d.refresh_token !== 'string') {
    throw new AccountError(errorText(d, `Connecting failed (HTTP ${res.status}).`));
  }
  return { accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000 };
}

/** The whole sign-in. Runs in the background service worker, so it survives the popup closing. */
export async function connect(): Promise<Account> {
  if (!canConnect()) throw new AccountError('This browser can’t connect to SEO Guru yet.');
  const { verifier, challenge } = await pkce();
  const state = randomString(16);
  const redirectUri = chrome.identity.getRedirectURL('oauth');
  const url = new URL('/connect', API);
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    scope: 'sites:read sites:write audits:read audits:write',
  }).toString();
  let back: string | undefined;
  try {
    back = await chrome.identity.launchWebAuthFlow({ url: url.toString(), interactive: true });
  } catch (e) {
    throw new AccountError(/did not approve|closed|canceled|cancelled/i.test(String((e as Error)?.message ?? e)) ? 'Connecting was cancelled.' : 'Connecting didn’t finish. Try again.');
  }
  const q = new URL(back ?? 'about:blank').searchParams;
  if (q.get('state') !== state) throw new AccountError('The answer didn’t match this request. Try again.');
  if (q.get('error')) throw new AccountError(q.get('error') === 'access_denied' ? 'You chose not to connect.' : 'Connecting failed. Try again.');
  const code = q.get('code');
  if (!code) throw new AccountError('SEO Guru sent no code. Try again.');
  const tokens = await tokenRequest({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri });
  const account: Account = { ...tokens, email: null, workspace: null };
  await writeAccount(account);
  try {
    const me = await api('/me');
    account.email = ((me.user as { email?: string })?.email as string) ?? null;
    account.workspace = ((me.organization as { name?: string })?.name as string) ?? null;
    await writeAccount({ ...(await readAccount())!, email: account.email, workspace: account.workspace });
  } catch {
    // Connected; the name shows next time
  }
  return account;
}

let refreshing: Promise<string> | null = null;

/** A working access token, refreshed (once, even if several calls ask at the same time) when it is about to expire. */
async function accessToken(): Promise<string> {
  const a = await readAccount();
  if (!a) throw new AccountError('Connect to SEO Guru first.');
  if (a.expiresAt - 60_000 > Date.now()) return a.accessToken;
  refreshing ??= (async () => {
    try {
      const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: a.refreshToken });
      await writeAccount({ ...a, ...fresh });
      return fresh.accessToken;
    } catch (e) {
      if (e instanceof AccountError && /refresh token|connection|removed/i.test(e.message)) {
        await clearAccount();
        throw new AccountError('Your connection to SEO Guru has ended. Connect again.');
      }
      throw e;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function api(path: string, init: { method?: string; body?: unknown } = {}): Promise<Record<string, unknown>> {
  const token = await accessToken();
  let res: Response;
  try {
    res = await fetch(`${API}/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new AccountError('Couldn’t reach SEO Guru. Check your connection and try again.');
  }
  const d = await readJson(res);
  if (res.status === 401) {
    await clearAccount();
    throw new AccountError('Your connection to SEO Guru has ended. Connect again.');
  }
  if (!res.ok) throw new AccountError(errorText(d, `Saving failed (HTTP ${res.status}).`));
  return d;
}

export interface SaveResult {
  siteId: string;
  siteName: string;
  fixed: number;
  newIssues: number;
  duplicate: boolean;
}

/** Saves a check made here (on the rendered page) to the account; the website is found or added by address. */
export async function saveReport(report: unknown): Promise<SaveResult> {
  try {
    const d = await api('/audits', { method: 'POST', body: { report } });
    const site = d.site as { id: string; name: string };
    const issues = d.issues as { fixed: string[]; newIssues: string[] } | null;
    return { siteId: site.id, siteName: site.name, fixed: issues?.fixed.length ?? 0, newIssues: issues?.newIssues.length ?? 0, duplicate: false };
  } catch (e) {
    if (e instanceof AccountError && /already saved/i.test(e.message)) return { siteId: '', siteName: '', fixed: 0, newIssues: 0, duplicate: true };
    throw e;
  }
}

/** Disconnects: ends the connection on SEO Guru too (RFC 7009), then forgets it here. */
export async function disconnect(): Promise<void> {
  const a = await readAccount();
  await clearAccount();
  if (!a) return;
  await fetch(`${API}/api/oauth/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: a.refreshToken, client_id: CLIENT_ID }).toString(),
  }).catch(() => {});
}

export const ACCOUNT_KEY = KEY;
