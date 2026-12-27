# SEO Checklist by SEO Guru

A Chrome extension that checks the SEO of the page you're on, in one click, and tells you what to fix.

## What it does

- Click the icon, then **Check this page**.
- It runs SEO Guru's check engine, the same 26 checks as the [SEO Guru](https://seoguru.anupammondal.in/) app, inside your browser.
- It reads the page as visitors see it, after JavaScript has run, plus three public files from the same site: `robots.txt`, `sitemap.xml` and `llms.txt`.
- You get a score out of 100, grouped by topic (on-page, content, technical, links, images, social, accessibility, AI search), with the worst problems first.
- Each problem says what's wrong and what to change. **How to fix** opens a step-by-step guide in SEO Guru.
- **Full report in SEO Guru** opens `https://seoguru.anupammondal.in/?url=<this page>` for the checks that need a server: link checks, page speed, history and PDF reports.

It can't check Chrome's own pages (`chrome://`) or the Chrome Web Store; Chrome doesn't let extensions read them.

## Install

[SEO Checklist on the Chrome Web Store](https://chromewebstore.google.com/detail/seo-checklist/jgigdhidhmgikfnccdnehcpgoggmagfh)

## Privacy

The check runs in your browser and nothing is sent anywhere, unless you tap **Full report in SEO Guru**, which opens SEO Guru with the page's address. Permissions are `activeTab` and `scripting` only. Full policy: [marketing/privacy.html](marketing/privacy.html).

## Development

Needs Node.js and a checkout of [anupammo/seo-guru](https://github.com/anupammo/seo-guru) next to this folder (or set `SEO_GURU_DIR`).

```sh
npm install
npm run sync-engine   # copy SEO Guru's checks into engine/
npm run build         # bundle into dist/
```

Load it in Chrome: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `dist/` folder.

```sh
npm run typecheck     # TypeScript check
npm test              # build, then run tests/extension.test.mjs
npm run zip           # build and write seo-checklist-<version>.zip for the store
```

Layout:

- `src/popup.ts`: the popup; runs the checks and shows the results.
- `src/collect.ts`: runs in the checked tab; reads the page and the three site files.
- `popup.html`, `popup.css`, `icons/`, `manifest.json`: copied into `dist/` as they are.
- `engine/`: SEO Guru's check engine, copied in by `npm run sync-engine`. Don't edit it here.
- `scripts/`: the sync and build scripts.
- `marketing/`: store description, privacy policy and promo images (not part of the upload).

## Updating the checks

The checks live in the SEO Guru app (`src/lib/checks`). To bring the extension up to date:

1. Pull the latest `seo-guru` checkout.
2. Run `npm run sync-engine` (use `SEO_GURU_DIR=/path/to/seo-guru npm run sync-engine` if it isn't at `../seo-guru`). `engine/SOURCE.md` records the commit it was copied from.
3. Run `npm run typecheck` and `npm test`.
4. If the number of checks changed, update it in `manifest.json`, `popup.html` and `marketing/description.txt`.
5. Bump `version` in both `manifest.json` and `package.json`, add a changelog entry below, then `npm run zip`.

## Publishing

In the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole), open SEO Checklist:

1. **Package**: upload `seo-checklist-<version>.zip`.
2. **Store listing**: paste the description from `marketing/description.txt`. Screenshots and promo tiles are uploaded here, not in the zip.
3. **Privacy practices**: single purpose is "check the SEO of the current page"; justify `activeTab` (read the page after you click) and `scripting` (run the read step in that tab); declare that no user data is collected; link the published copy of `marketing/privacy.html` as the privacy policy.
4. Submit for review.

## Changelog

### 2.0.0 (27 Dec 2026)

- Renamed to "SEO Checklist by SEO Guru".
- Runs SEO Guru's check engine: 26 checks instead of 9, scored the same way as the app.
- Checks the page after JavaScript has run, and reads the site's `robots.txt`, `sitemap.xml` and `llms.txt`.
- New checks include social previews, accessibility basics, AI crawlers and `llms.txt`.
- Adds "How to fix" guides and "Full report in SEO Guru".
- Rebuilt in TypeScript with a build step; the upload zip is made by `npm run zip`.

### 1.1.1

- Previous release: 9 basic on-page checks, run in the popup.

## License

GNU General Public License v3.0. See [LICENSE](LICENSE).

Developer: [Anupam Mondal](https://anupammondal.in)
