# SEO Checklist by SEO Guru

A browser extension for Chrome, Edge and Firefox that checks the SEO of the page you're on, in one click, and tells you what to fix.

## What it does

- Click the icon, then **Check this page**.
- It runs SEO Guru's check engine, the same 26 checks as the [SEO Guru](https://seoguru.anupammondal.in/) app, inside your browser.
- It reads the page as visitors see it, after JavaScript has run, plus three public files from the same site: `robots.txt`, `sitemap.xml` and `llms.txt`.
- You get a score out of 100, grouped by topic (on-page, content, technical, links, images, social, accessibility, AI search), with the worst problems first.
- Each problem says what's wrong and what to change. **How to fix** opens a step-by-step guide in SEO Guru.
- **Show on page** outlines the problems on the page itself: images without alt text, links without text and heading problems (no H1, more than one H1, no H2, skipped levels such as an H4 straight after an H2), each with a small label. The **Show on page** link on those checks scrolls to the first one. Turning it off, **Check again** or reloading the page removes every mark.
- The **Side panel** button (top right of the popup) keeps the results open beside the page while you browse. The panel says which page the results are for and tells you when you've moved to another tab; **Check again** checks the tab you're on.
- **Connect to SEO Guru** (Chrome and Edge, at the bottom of the popup) links the extension to your SEO Guru account. After that, **Save to my account** saves the check you just ran to that website's history in SEO Guru (the site is added if it's new) and says what was fixed or is new since the last saved check. **Disconnect** ends it here and on SEO Guru. Sign-in is OAuth with PKCE through the browser's own sign-in window (`chrome.identity.launchWebAuthFlow`); the extension keeps a 1-hour access key and a 90-day renewal key, rotated on each use, in `chrome.storage.local`.
- **Full report in SEO Guru** opens `https://seoguru.anupammondal.in/?url=<this page>` for the checks that need a server: link checks, page speed, history and PDF reports.

It can't check the browser's own pages (`chrome://`, `about:`) or the add-on stores; browsers don't let extensions read them.

In Firefox there is no **Side panel** button: Firefox has no side panel API, and its own sidebar isn't given access to the page you click the icon on. **Connect to SEO Guru** is not in the Firefox version yet (SEO Guru accepts only the Chrome and Edge sign-in address for now). Everything else works the same.

In the side panel, Chrome only lets the extension read a tab after you click the SEO Checklist icon on that tab (that click is what grants `activeTab`; a click inside the panel doesn't). If you switch to a tab you haven't clicked the icon on, the panel says so: click the icon there, then **Check again**.

## Install

[SEO Checklist on the Chrome Web Store](https://chromewebstore.google.com/detail/seo-checklist/jgigdhidhmgikfnccdnehcpgoggmagfh). The same package works in Microsoft Edge (see [Publishing to Microsoft Edge Add-ons](#publishing-to-microsoft-edge-add-ons)). Firefox uses its own build (see [Publishing to Firefox](#publishing-to-firefox-addonsmozillaorg)).

## Privacy

The check runs in your browser and nothing is sent anywhere, unless you tap **Full report in SEO Guru**, which opens SEO Guru with the page's address, or you connect your account and press **Save to my account**, which sends that one check's results to your account. **Show on page** only changes how the page looks in your own browser, until you turn it off or reload. Permissions are `activeTab`, `scripting`, `sidePanel`, `identity` and `storage` (the last two only for Connect, and not in the Firefox build); none of them shows an install warning (the test checks this), and there are no host permissions. Full policy: [marketing/privacy.html](marketing/privacy.html).

## Development

Needs Node.js and a checkout of [anupammo/seo-guru](https://github.com/anupammo/seo-guru) next to this folder (or set `SEO_GURU_DIR`).

```sh
npm install
npm run sync-engine   # copy SEO Guru's checks into engine/
npm run build         # bundle into dist/
```

Load it in Chrome: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `dist/` folder.

Load it in Firefox: `npm run build:firefox`, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose `dist-firefox/manifest.json`.

```sh
npm run typecheck     # TypeScript check
npm test              # build, then run tests/extension.test.mjs
npm run zip           # build and write seo-checklist-<version>.zip for the store
npm run zip:firefox   # Firefox build: seo-checklist-firefox-<version>.zip
npm run zip:source    # source zip addons.mozilla.org asks for
npm run test:firefox  # Mozilla's validator, then install in a real Firefox (see tests/firefox.test.mjs)
```

Layout:

- `src/popup.ts`: the popup; runs the checks and shows the results.
- `src/collect.ts`: runs in the checked tab; reads the page and the three site files.
- `src/highlight.ts`: runs in the checked tab for **Show on page**; finds and marks the problems with the same rules as the checks, and removes the marks.
- `popup.html` is also the side panel page. It works out where it is open (popup, side panel or tab; `?panel=1` forces the side-panel layout) and only the popup is fixed at 380px wide.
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
3. **Privacy practices**: single purpose is "check the SEO of the current page"; justify `activeTab` (read the page after you click), `scripting` (run the read step in that tab, and draw or remove the **Show on page** outlines) `sidePanel` (show the same results in the browser's side panel when you press the **Side panel** button), `identity` (open SEO Guru's sign-in when you press **Connect to SEO Guru**) and `storage` (keep the connection keys); under data usage, from 2.2.0 tick **Authentication information** (the SEO Guru keys) and **Website content** (the results of a check the user chooses to save to their own account), and certify they are used only for that and not sold or transferred; link the published copy of `marketing/privacy.html` as the privacy policy.
4. Submit for review.

## Publishing to Microsoft Edge Add-ons

Edge runs Chrome extensions, so the same `seo-checklist-<version>.zip` is uploaded unchanged. Nothing in the code is Chrome-only: it uses the `chrome.*` APIs Edge supports, Edge has the same side panel API (the **Side panel** button hides itself in a browser without it), and the add-on stores of both browsers are recognised as pages that can't be checked.

1. Sign in to [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview) with a Microsoft account and register as an Edge extension developer (free) if you haven't yet.
2. **Create new extension**, then upload `seo-checklist-<version>.zip` on the **Packages** page. Partner Center reads the name, version and permissions from `manifest.json`.
3. **Availability**: Public, all markets (or the markets you want).
4. **Properties**: category **Productivity** (or Developer tools); privacy policy: **Yes**, with the same privacy policy URL as the Chrome listing (the published copy of `marketing/privacy.html`); website `https://seoguru.anupammondal.in/`; support: `https://github.com/anupammo/seo-checklist/issues`.
5. **Store listings** (English): description from `marketing/description.txt` (Edge asks for at least 250 characters; the file is longer), a 300×300 logo (`icons/icon128.png` scaled up, or a 300×300 export), the screenshots from `screenshots/` (640×480 or 1280×800) and, optionally, a 440×280 small promo tile from `marketing/`.
6. **Submit**, adding a note for certification: "Click the icon on any website, then Check this page. Show on page outlines problems on the page; the Side panel button shows the results beside the page. No account or test login needed."
7. Review usually takes a few business days. For updates, upload the new zip on **Packages** and submit again; bump the version first, as for Chrome.

## Publishing to Firefox (addons.mozilla.org)

Firefox gets its own build, because its manifest differs: an add-on id, the data-collection statement Mozilla requires for new add-ons ("no data collected"), and no side panel. The code is the same.

1. `npm install`, then `npm run zip:firefox` (writes `seo-checklist-firefox-<version>.zip`) and `npm run zip:source` (writes `seo-checklist-source-<version>.zip` from the committed files).
2. Optional but recommended: `npm run lint:firefox` runs Mozilla's validator, the same one addons.mozilla.org runs on upload. It should show 0 errors; two warnings that `sidePanel.open` isn't supported are expected (the call only runs where the API exists).
3. Sign in to the [Add-on Developer Hub](https://addons.mozilla.org/developers/) with a Firefox account (free), **Submit a New Add-on**, choose **On this site** (listed), and upload `seo-checklist-firefox-<version>.zip`.
4. **Source code**: answer **Yes** (the popup is bundled by esbuild) and upload `seo-checklist-source-<version>.zip`. Build instructions for the reviewer: "Node.js 20+, `npm ci`, `npm run build:firefox`; output in `dist-firefox/`. The `engine/` folder is a copy of SEO Guru's open check code, already included."
5. **Describe the add-on**: name and summary from `manifest.json`, description from `marketing/description.txt`, category **Search Tools** or **Web Development**, homepage `https://seoguru.anupammondal.in/`, support site `https://github.com/anupammo/seo-checklist/issues`, licence GPL v3, privacy policy: paste or link the published `marketing/privacy.html`. Screenshots from `screenshots/`.
6. Reviewer notes: "Click the toolbar icon on any website, then Check this page. Show on page outlines problems on the page. No account or test login needed. No data is collected or sent."
7. Automated review usually signs listed add-ons within minutes to a day; a person may review it later. For updates, bump the version, run both zips again and upload them under **Upload a New Version**.

Firefox for Android (142+) is declared as supported in the manifest; you can untick it at submission if you'd rather list it for desktop only. It hasn't been tested on Android.

## Changelog

### 2.2.0 (1 Jan 2027)

- **Connect to SEO Guru** and **Save to my account** (Chrome and Edge): save a check to the site's history in your SEO Guru account, see what was fixed or is new since the last saved check, and disconnect at any time. Nothing is sent unless you connect and press Save.
- New `identity` and `storage` permissions (no install warning) and a small background worker that runs the sign-in, so it finishes even if the popup closes. Not in the Firefox build.
- Privacy policy updated (section 5).

### Firefox build (31 Dec 2026)

- New Firefox version from the same code (`npm run zip:firefox`): popup only, no side panel; declares no data collection; needs Firefox 140 or later. Checked with Mozilla's validator (0 errors) and installed in a real Firefox 162.
- addons.mozilla.org pages are recognised as pages that can't be checked.

### 2.1.0 (27 Dec 2026)

- **Show on page**: outlines images without alt text, links without text and heading problems on the page, with readable labels. **Show on page** links on those checks scroll to the first problem. Marks are removed when you turn it off, on **Check again** and on reload.
- **Side panel**: the **Side panel** button in the popup keeps the results beside the page. The panel shows which page the results are for, notices when you switch tabs, and **Check again** checks the tab you're on. On a tab the extension hasn't been given access to, it tells you to click the icon there first.
- The results now show the page title and the time of the check.
- New `sidePanel` permission (no install warning). Works in Microsoft Edge with the same package.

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
