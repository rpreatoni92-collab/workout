import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, relative, sep } from 'node:path';
import { Script } from 'node:vm';
import { ROOT, inside } from './lib.mjs';

// Local, explicit dependency order. Each module keeps its own lexical scope.
// The standalone boots the same application/profile coordinator. Only cloud
// transport and public configuration are replaced, within this generated file.
const stubs = new Map([
  ['config.js', "const config = Object.freeze({ supabaseUrl: '', supabasePublishableKey: '', appUrl: '', sdkUrl: '' });\nexport default config;"],
  ['src/services/club.js', "export async function createClubGateway() { throw new Error('Questa copia è locale. Apri il sito pubblicato per collegare il gruppo.'); }"]
]);
const paths = ['config.js', 'src/services/club.js',
  'src/domain/exercises.js', 'src/domain/progression.js', 'src/domain/analytics.js', 'src/domain/training.js',
  'src/domain/catalog.js', 'src/domain/generator.js', 'src/ui/primitives.js', 'src/ui/experience.js',
  'src/app.js', 'src/services/actions.js', 'src/services/profiles.js', 'src/services/sync.js',
  'src/services/updates.js', 'src/main.js'];
const styles = ['src/styles/app.css', 'src/styles/theme.css', 'src/styles/ironvale.css'];
const assetTypes = { 'icons/icon.svg': 'image/svg+xml', 'icons/mark.svg': 'image/svg+xml', 'icons/apple-touch-icon.png': 'image/png' };
const assetUris = new Map();
for (const [path, type] of Object.entries(assetTypes)) {
  const data = await readFile(resolve(ROOT, 'public', path));
  assetUris.set(`./${path}`, `data:${type};base64,${data.toString('base64')}`);
}
function inlineAssets(text) {
  for (const [path, uri] of assetUris) text = text.split(path).join(uri);
  return text;
}
const identifier = /^[A-Za-z_$][\w$]*$/;
function namedBindings(text, label) {
  return text.split(',').map(part => part.trim()).filter(Boolean).map(part => {
    const match = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(part);
    if (!match) throw new Error(`Binding non supportato in ${label}: ${part}`);
    return { original: match[1], local: match[2] || match[1] };
  });
}
const parts = [], available = new Map();
for (const path of paths) {
  let source = stubs.has(path) ? stubs.get(path) : await readFile(resolve(ROOT, path), 'utf8');
  if (path === 'src/main.js') {
    const startup = /if \(typeof document !== 'undefined' && typeof window !== 'undefined'\) boot\(\);/;
    if (!startup.test(source)) throw new Error('Avvio automatico main.js non riconosciuto: aggiorna esplicitamente il bundler.');
    // A standalone has no companion sw.js, even if somebody serves it over HTTP.
    source = source.replace(startup, "if (typeof document !== 'undefined' && typeof window !== 'undefined') boot({ navigator: null });");
  }
  source = source.replace(/^[\t ]*import[\t ]+(.+?)[\t ]+from[\t ]+(['"])([^'"]+)\2[\t ]*;?[\t ]*$/gm, (_, clause, quote, specifier) => {
    const target = resolve(dirname(resolve(ROOT, path)), specifier);
    const dependency = relative(ROOT, target).split(sep).join('/');
    if (!specifier.startsWith('.') || !inside(ROOT, target) || !available.has(dependency))
      throw new Error(`Dipendenza locale non inclusa prima di ${path}: ${specifier}`);
    const exports = available.get(dependency), reference = `__modules[${JSON.stringify(dependency)}]`;
    const declarations = [];
    let remaining = clause.trim();
    const defaultMatch = /^([A-Za-z_$][\w$]*)(?:\s*,\s*|$)/.exec(remaining);
    if (defaultMatch) {
      if (!exports.has('default')) throw new Error(`Export default mancante in ${dependency}`);
      declarations.push(`const ${defaultMatch[1]} = ${reference}.default;`);
      remaining = remaining.slice(defaultMatch[0].length).trim();
    }
    if (remaining.startsWith('{') && remaining.endsWith('}')) {
      const bindings = namedBindings(remaining.slice(1, -1), path);
      for (const binding of bindings) if (!exports.has(binding.original))
        throw new Error(`Export ${binding.original} mancante in ${dependency}`);
      declarations.push(`const { ${bindings.map(binding => `${binding.original}: ${binding.local}`).join(', ')} } = ${reference};`);
    } else if (remaining) {
      const namespace = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(remaining);
      if (!namespace) throw new Error(`Import non supportato in ${path}: ${clause}`);
      declarations.push(`const ${namespace[1]} = ${reference};`);
    }
    if (!declarations.length) throw new Error(`Import vuoto in ${path}`);
    return declarations.join('\n');
  });
  const exported = new Map();
  source = source.replace(/^export\s+default\s+([A-Za-z_$][\w$]*)\s*;?[\t ]*$/gm, (_, local) => {
    exported.set('default', local); return '';
  });
  source = source.replace(/^export\s+((?:async\s+)?function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm, (_, kind, local) => {
    exported.set(local, local); return `${kind} ${local}`;
  });
  source = source.replace(/^export\s+\{([^}]+)\}\s*;?[\t ]*$/gm, (_, bindings) => {
    for (const binding of namedBindings(bindings, path)) exported.set(binding.local, binding.original);
    return '';
  });
  if (/^\s*(?:import|export)\b/m.test(source) || /\bimport\s*\(/.test(source))
    throw new Error(`Dipendenza non inclusa nell’esportazione: ${path}`);
  if ([...exported.values()].some(local => !identifier.test(local))) throw new Error(`Export non valido in ${path}`);
  available.set(path, new Set(exported.keys()));
  const result = [...exported].map(([name, local]) => `${JSON.stringify(name)}: ${local}`).join(', ');
  parts.push(`// ${path}\n__modules[${JSON.stringify(path)}] = (() => {\n${inlineAssets(source)}\nreturn Object.freeze({ ${result} });\n})();`);
}
const code = `(() => {\n'use strict';\nconst __modules = Object.create(null);\n${parts.join('\n\n')}\n})();`;
new Script(code, { filename: 'ironvale-standalone.js' }); // Parse only: browser code is not executed here.
let html = await readFile(resolve(ROOT, 'index.html'), 'utf8');
for (const path of styles) {
  const css = await readFile(resolve(ROOT, path), 'utf8');
  if (/@import\s|url\(\s*['"]?(?!data:)[^\s'"\)]/i.test(css)) throw new Error(`CSS con risorse esterne: ${path}`);
  const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const link = new RegExp(`<link\\b[^>]*href=["']\\./${escapedPath}["'][^>]*>`, 'i');
  if (!link.test(html)) throw new Error(`Foglio di stile non collegato: ${path}`);
  html = html.replace(link, () => `<style>\n${css}\n</style>`);
}
html = html.replace(/<link\b[^>]*\brel=["']manifest["'][^>]*>\s*/gi, '');
html = inlineAssets(html);
const entry = /<script\b[^>]*\bsrc=["']\.\/src\/main\.js["'][^>]*>\s*<\/script>/i;
if (!entry.test(html)) throw new Error('Entry point main.js non trovato.');
html = html.replace(entry, () => `<script>\n${code.replace(/<\/script/gi, '<\\/script')}\n</script>`);
if (/<(?:script|link|img)\b[^>]*\b(?:src|href)=["'](?!data:|#)/i.test(html)) throw new Error('L’esportazione contiene ancora una risorsa esterna.');
const directory = resolve(ROOT, 'exports');
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, 'ironvale.html'), html);
console.log(`Standalone pronta: exports/ironvale.html (${Buffer.byteLength(html)} byte). Stessa app con quattro profili locali; nessun SDK o service worker esterno.`);
