// Bundles the popup and copies the extension files into dist/. `--zip` also writes the store upload.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['src/popup.ts'],
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome110',
  outfile: 'dist/popup.js',
  alias: { '@/lib': resolve('engine/lib') },
  legalComments: 'none',
});
for (const f of ['manifest.json', 'popup.html', 'popup.css', 'icons', 'LICENSE']) cpSync(f, `dist/${f}`, { recursive: true });
if (process.argv.includes('--zip')) {
  const { version } = JSON.parse(readFileSync('manifest.json', 'utf8'));
  execSync(`cd dist && zip -qr ../seo-checklist-${version}.zip .`);
  console.log(`seo-checklist-${version}.zip written`);
}
console.log('dist/ built');
