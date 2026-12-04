import { readFile, stat } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, filesIn, inside } from './lib.mjs';
import { verifyDatabaseFiles } from './check-database.mjs';

const issues = (await verifyDatabaseFiles(ROOT)).issues;
const files = [...await filesIn(resolve(ROOT, 'src')), ...await filesIn(resolve(ROOT, 'scripts')),
  ...await filesIn(resolve(ROOT, 'public')), resolve(ROOT, 'config.js')];
let count = 0;
for (const file of files.filter(file => /\.(?:m?js)$/.test(file))) {
  const checked = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (checked.status !== 0) issues.push(`Sintassi: ${relative(ROOT, file)}\n${checked.stderr.trim()}`);
  const source = await readFile(file, 'utf8');
  count += 1;
  if (file.startsWith(resolve(ROOT, 'src'))) {
    if (/\b(?:eval|Function)\s*\(/.test(source)) issues.push(`Esecuzione dinamica da verificare: ${relative(ROOT, file)}`);
    if (/\son(?:click|change|submit|load|error|input)\s*=\s*["']/.test(source)) issues.push(`Handler HTML inline: ${relative(ROOT, file)}`);
  }
  for (const match of source.matchAll(/^\s*import\s+(?:[^;]*?\s+from\s*)?['"]([^'"]+)['"]/gm)) {
    if (!match[1].startsWith('.')) continue;
    const target = resolve(dirname(file), match[1]);
    if (!inside(ROOT, target)) { issues.push(`Import fuori progetto: ${relative(ROOT, file)}`); continue; }
    try { if (!(await stat(target)).isFile()) issues.push(`Import non valido: ${relative(ROOT, target)}`); }
    catch { issues.push(`Import mancante: ${relative(ROOT, target)}`); }
  }
}
const html = await readFile(resolve(ROOT, 'index.html'), 'utf8');
if (/\son[a-z]+\s*=\s*["']/i.test(html)) issues.push('index.html contiene handler JavaScript inline.');
for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (!/\bsrc\s*=/.test(match[1]) && match[2].trim()) issues.push('index.html contiene uno script inline.');
}
for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
  const reference = match[1];
  if (/^(?:https?:|data:|#)/.test(reference)) continue;
  if (!reference.startsWith('./')) { issues.push(`Riferimento non relativo a GitHub Pages: ${reference}`); continue; }
  const name = reference.slice(2).split(/[?#]/)[0];
  const targets = [resolve(ROOT, name), resolve(ROOT, 'public', name)];
  const exists = await Promise.all(targets.map(target => inside(ROOT, target) ? stat(target).then(s => s.isFile()).catch(() => false) : false));
  if (!exists.some(Boolean)) issues.push(`Risorsa mancante: ${reference}`);
}
const manifest = JSON.parse(await readFile(resolve(ROOT, 'public/manifest.webmanifest'), 'utf8'));
if (manifest.start_url !== './' || manifest.scope !== './') issues.push('Il manifest deve essere relativo alla cartella pubblicata.');
for (const icon of manifest.icons || []) {
  try { await stat(resolve(ROOT, 'public', icon.src)); } catch { issues.push(`Icona manifest mancante: ${icon.src}`); }
}
if (issues.length) { console.error(issues.join('\n')); process.exitCode = 1; }
else console.log(`Controlli statici completati: sintassi di ${count} moduli, import locali, HTML e manifest.`);
