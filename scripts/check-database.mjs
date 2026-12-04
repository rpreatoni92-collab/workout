import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const REQUIRED = [
  ['supabase/migrations/20261130000000_user_state.sql', 'create schema passo_private'],
  ['supabase/migrations/20261202000000_exercise_library.sql', 'function passo_private.app_state_schema_v2()'],
  ['supabase/migrations/20261203000000_trusted_profiles.sql', 'function ironvale_private.app_state_schema_v3()'],
  ['supabase/seed-catalog.sql', 'insert into public.exercise_catalog'],
  ['supabase/tests/database/user_state.test.sql', 'extensions.plan('],
  ['supabase/tests/database/exercise_library.test.sql', 'extensions.plan('],
  ['supabase/tests/database/trusted_profiles.test.sql', 'extensions.plan('],
  ['supabase/config.toml', '[db.seed]']
];

const block = (source, name) => source.match(new RegExp(`^\\[${name.replaceAll('.', '\\.')}\\]\\s*\\n([\\s\\S]*?)(?=^\\[|$(?![\\s\\S]))`, 'm'))?.[1] || '';

/**
 * Package preflight, not a SQL execution engine. It catches incomplete manual
 * uploads before Docker starts and validates embedded schema/catalog JSON.
 */
export async function verifyDatabaseFiles(root = ROOT) {
  const issues = [], sources = new Map(), schemas = [], definitions = new Set(), references = [];
  for (const [file, marker] of REQUIRED) {
    try {
      const source = await readFile(resolve(root, file), 'utf8'); sources.set(file, source);
      if (!source.includes(marker)) issues.push(`${file}: contenuto diverso dal file previsto nel rilascio.`);
    } catch { issues.push(`${file}: file mancante. Carica anche le cartelle e le migrazioni originali del pacchetto completo.`); }
  }
  function inspect(value) {
    if (!value || typeof value !== 'object') return;
    if (value.definitions && typeof value.definitions === 'object') for (const name of Object.keys(value.definitions)) definitions.add(name);
    if (typeof value.$ref === 'string') references.push(value.$ref);
    for (const child of Object.values(value)) inspect(child);
  }
  for (const [file, source] of sources) {
    if (!file.includes('/migrations/')) continue;
    for (const match of source.matchAll(/\$(schema|json)\$([\s\S]*?)\$\1\$/g)) {
      try { const schema = JSON.parse(match[2]); schemas.push(schema); inspect(schema); }
      catch { issues.push(`${file}: JSON Schema incorporato non valido.`); }
    }
    for (const match of source.matchAll(/'\{definitions,([^},]+)\}'/g)) definitions.add(match[1]);
    // Single-quoted JSON constants used by jsonb_set are parsed without trying
    // to interpret PL/pgSQL. Apostrophes are SQL-escaped by doubling them.
    for (const match of source.matchAll(/'((?:[^']|'')*)'/g)) {
      const value = match[1].replaceAll("''", "'");
      if (/^\s*\{\s*"/.test(value) || /^\s*\[\s*"/.test(value)) {
        try { inspect(JSON.parse(value)); } catch { issues.push(`${file}: costante JSON non valida.`); }
      }
    }
  }
  for (const ref of new Set(references)) {
    if (!/^#\/definitions\/[^/]+$/.test(ref) || !definitions.has(ref.slice('#/definitions/'.length))) issues.push(`JSON Schema: riferimento non risolto ${ref}.`);
  }
  const config = sources.get('supabase/config.toml') || '';
  const seed = block(config, 'db.seed'), auth = block(config, 'auth'), api = block(config, 'api');
  if (!/^enabled\s*=\s*true\b/m.test(seed) || !/sql_paths\s*=\s*\[\s*['"]\.\/seed-catalog\.sql['"]\s*\]/.test(seed)) issues.push('supabase/config.toml: abilita il seed locale con sql_paths = ["./seed-catalog.sql"].');
  if (!/^enable_anonymous_sign_ins\s*=\s*true\b/m.test(auth)) issues.push('supabase/config.toml: il test locale richiede Anonymous Sign-Ins attivo.');
  if (/^(?:schemas|extra_search_path)\s*=.*(?:passo_private|ironvale_private)/m.test(api)) issues.push('Supabase API: gli schemi privati non devono essere esposti.');
  let catalogCount = 0;
  const catalogLiteral = sources.get('supabase/seed-catalog.sql')?.match(/\$ironvale_catalog\$([\s\S]*?)\$ironvale_catalog\$/)?.[1];
  try {
    const catalog = JSON.parse(catalogLiteral || 'null');
    if (!Array.isArray(catalog) || catalog.length < 120) throw new Error('incomplete');
    catalogCount = catalog.length;
    const ids = new Set(), muscles = new Map();
    for (const item of catalog) {
      if (!item || typeof item.id !== 'string' || ids.has(item.id) || !item.name || !item.primaryMuscle || !Array.isArray(item.instructions) || !item.instructions.length) throw new Error('invalid-entry');
      ids.add(item.id); muscles.set(item.primaryMuscle, (muscles.get(item.primaryMuscle) || 0) + 1);
    }
    if (muscles.size !== 12 || [...muscles.values()].some(count => count < 10)) throw new Error('coverage');
  } catch { issues.push('supabase/seed-catalog.sql: servono almeno 120 esercizi univoci e 10 per ciascuno dei 12 gruppi muscolari.'); }
  return { issues, files: sources.size, embeddedSchemas: schemas.length, catalogCount };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await verifyDatabaseFiles();
  if (result.issues.length) { console.error(result.issues.join('\n')); process.exitCode = 1; }
  else console.log(`Pacchetto database completo: ${result.files} file, ${result.embeddedSchemas} blocchi JSON Schema, ${result.catalogCount} esercizi. PostgreSQL viene verificato separatamente da supabase test db.`);
}
