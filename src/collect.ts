/**
 * Runs inside the checked tab (chrome.scripting.executeScript), so it sees the page after JavaScript ran.
 * Must be self-contained: Chrome serialises this function, nothing from the module scope comes along.
 * robots.txt, sitemap.xml and llms.txt are read from the page's own site, the same three files the app reads.
 */
export async function collectPage() {
  const origin = location.origin;
  const read = async (path: string) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(origin + path, { signal: ctrl.signal, credentials: 'omit', redirect: 'follow' });
      const body = (await res.text()).slice(0, 512 * 1024);
      return { status: res.status, type: res.headers.get('content-type') ?? '', body };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const [robots, sitemap, llms] = await Promise.all([read('/robots.txt'), read('/sitemap.xml'), read('/llms.txt')]);
  const doctype = document.doctype ? `<!DOCTYPE ${document.doctype.name}>` : '';
  return {
    url: location.href,
    html: doctype + document.documentElement.outerHTML,
    signals: {
      // Read in the browser after scripts ran, so checks word their hints for the rendered page.
      rendered: true,
      robotsTxt: robots && robots.status === 200 ? robots.body : null,
      sitemapFound: !!sitemap && sitemap.status === 200 && /<(urlset|sitemapindex)[\s>]/i.test(sitemap.body),
      llmsTxtFound:
        !!llms && llms.status === 200 && !/html/i.test(llms.type) && !/^\s*</.test(llms.body) && llms.body.trim().length > 0,
    },
  };
}
