// Copies SEO Guru's check engine into engine/ so this extension scores pages exactly like the app.
// Usage: SEO_GURU_DIR=../seo-guru npm run sync-engine   (default ../seo-guru)
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const src = resolve(process.env.SEO_GURU_DIR ?? '../seo-guru');
const out = resolve('engine/lib');
rmSync('engine', { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(src, 'src/lib/checks'), join(out, 'checks'), { recursive: true });
for (const f of ['types.ts', 'textWidth.ts', 'score.ts', 'checkGuides.ts']) cpSync(join(src, 'src/lib', f), join(out, f));
// types.ts names two server-only types; the extension never fills those fields, so stub them.
writeFileSync(join(out, 'linkCheck.ts'), '// Stub: link checks run in the app only.\nexport type LinkResult = Record<string, unknown>;\n');
writeFileSync(join(out, 'pagespeed.ts'), "// Stub: speed tests run in the app only.\nexport type Strategy = 'mobile' | 'desktop';\nexport type CoreWebVitals = Record<string, unknown>;\n");
const commit = execSync('git rev-parse --short HEAD', { cwd: src }).toString().trim();
writeFileSync('engine/SOURCE.md', `Copied from anupammo/seo-guru \`src/lib\` at commit ${commit} by \`npm run sync-engine\`. Do not edit here; change the app and sync again.\n`);
console.log(`engine/ synced from ${src} @ ${commit}`);
