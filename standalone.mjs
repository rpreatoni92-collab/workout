import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { ROOT } from './lib.mjs';

const paths = ['src/domain/progression.js', 'src/app.js', 'src/services/actions.js'];
const parts = [];
for (const path of paths) {
  let source = await readFile(resolve(ROOT, path), 'utf8');
  source = source.replace(/^\s*import\s+\{\s*PassoCore\s*\}\s+from\s+['"]\.\/domain\/progression\.js['"];?\s*$/gm, '');
  source = source.replace(/^export\s+default\s+PassoCore;?\s*$/gm, '');
  source = source.replace(/^export\s+(?=(?:const|let|function|class)\b)/gm, '');
  if (/^\s*(?:import|export)\b/m.test(source) || /\bimport\s*\(/.test(source))
    throw new Error(`Dipendenza non inclusa nell’esportazione: ${path}`);
  parts.push(`// ${path}\n${source}`);
}
const code = `(() => {\n'use strict';\n${parts.join('\n\n')}\nconst app = createApp({ cloudEnabled: false });\nbindActions(document, app);\napp.init();\n})();`;
new Script(code, { filename: 'passo-standalone.js' }); // Parse only: browser code is not executed here.
let html = await readFile(resolve(ROOT, 'index.html'), 'utf8');
for (const path of ['src/styles/app.css', 'src/styles/theme.css']) {
  const css = await readFile(resolve(ROOT, path), 'utf8');
  if (/@import\s|url\(\s*['"]?(?!data:)[^\s'"\)]/i.test(css)) throw new Error(`CSS con risorse esterne: ${path}`);
  const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const link = new RegExp(`<link\\b[^>]*href=["']\\./${escapedPath}["'][^>]*>`, 'i');
  if (!link.test(html)) throw new Error(`Foglio di stile non collegato: ${path}`);
  html = html.replace(link, `<style>\n${css}\n</style>`);
}
html = html.replace(/<link\b[^>]*\brel=["'](?:manifest|icon|apple-touch-icon)["'][^>]*>\s*/gi, '');
const entry = /<script\b[^>]*\bsrc=["']\.\/src\/main\.js["'][^>]*>\s*<\/script>/i;
if (!entry.test(html)) throw new Error('Entry point main.js non trovato.');
html = html.replace(entry, `<script>\n${code.replace(/<\/script/gi, '<\\/script')}\n</script>`);
if (/<(?:script|link)\b[^>]*\b(?:src|href)=["'](?!data:|#)/i.test(html)) throw new Error('L’esportazione contiene ancora una risorsa esterna.');
const directory = resolve(ROOT, 'exports');
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, 'passo-allenamento.html'), html);
console.log(`Standalone pronta: exports/passo-allenamento.html (${Buffer.byteLength(html)} byte). Modalità locale, senza autenticazione o SDK esterni.`);
