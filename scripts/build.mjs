// Bundles the popup and copies the extension files into dist/ (Chrome and Edge).
// `--firefox` builds dist-firefox/ instead, with the manifest Firefox needs. `--zip` also writes the store upload.
// `--source` writes the source zip that addons.mozilla.org asks for (see README, "Publishing to Firefox").
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

const firefox = process.argv.includes('--firefox');
const out = firefox ? 'dist-firefox' : 'dist';
const { version } = JSON.parse(readFileSync('manifest.json', 'utf8'));

if (process.argv.includes('--source')) {
  execSync(`git archive --format=zip -o seo-checklist-source-${version}.zip HEAD`);
  console.log(`seo-checklist-source-${version}.zip written (committed files at HEAD)`);
  process.exit(0);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: firefox ? ['src/popup.ts'] : ['src/popup.ts', 'src/background.ts'],
  bundle: true,
  // Firefox reviewers read the shipped code: keep it unminified there (the source zip is still required).
  minify: !firefox,
  format: 'iife',
  platform: 'browser',
  target: firefox ? 'firefox140' : 'chrome110',
  outdir: out,
  alias: { '@/lib': resolve('engine/lib') },
  legalComments: 'none',
});
for (const f of ['popup.html', 'popup.css', 'icons', 'LICENSE']) cpSync(f, `${out}/${f}`, { recursive: true });
writeFileSync(`${out}/manifest.json`, JSON.stringify(firefox ? firefoxManifest() : manifest(), null, 2) + '\n');

if (process.argv.includes('--zip')) {
  const zip = `seo-checklist-${firefox ? 'firefox-' : ''}${version}.zip`;
  execSync(`cd ${out} && zip -qr ../${zip} .`);
  console.log(`${zip} written`);
}
console.log(`${out}/ built`);

function manifest() {
  return JSON.parse(readFileSync('manifest.json', 'utf8'));
}

/**
 * Firefox has no side panel API (it has its own sidebar, which gets no activeTab grant, so it couldn't read the page):
 * the Firefox build is the popup only; the Side panel button already hides itself when chrome.sidePanel is missing.
 */
function firefoxManifest() {
  const m = manifest();
  delete m.side_panel;
  // No "Connect to SEO Guru" in Firefox yet: SEO Guru accepts only the Chrome / Edge sign-in address. The popup hides it.
  delete m.background;
  m.permissions = m.permissions.filter((p) => !['sidePanel', 'identity', 'storage'].includes(p));
  m.browser_specific_settings = {
    gecko: {
      id: 'seo-checklist@seoguru.anupammondal.in',
      // 140 is the first Firefox that reads data_collection_permissions, which new add-ons must declare.
      strict_min_version: '140.0',
      data_collection_permissions: { required: ['none'] },
    },
    // Firefox for Android reads data_collection_permissions from 142.
    gecko_android: { strict_min_version: '142.0' },
  };
  return m;
}
