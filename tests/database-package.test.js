import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyDatabaseFiles } from '../scripts/check-database.mjs';
const ROOT = fileURLToPath(new URL('../', import.meta.url));
async function isolated(action) {
  const folder = await mkdtemp(resolve(ROOT, '.database-check-'));
  try { await cp(resolve(ROOT, 'supabase'), resolve(folder, 'supabase'), { recursive: true }); await action(folder); }
  finally { await rm(folder, { recursive: true, force: true }); }
}

test('Complete release includes migrations, test fixtures and all catalogue groups', async () => {
  const result = await verifyDatabaseFiles(ROOT);
  assert.deepEqual(result.issues, []); assert.ok(result.catalogCount >= 120);
});

test('Missing original migration is detected before Supabase startup with the exact path to restore', async () => {
  await isolated(async root => {
    await rm(resolve(root, 'supabase/migrations/20261130000000_user_state.sql'));
    const result = await verifyDatabaseFiles(root);
    assert.ok(result.issues.some(text => text.includes('20261130000000_user_state.sql') && text.includes('file mancante')));
  });
});

test('A partial manual upload cannot omit the new profile migration or catalogue seed', async () => {
  await isolated(async root => {
    await rm(resolve(root, 'supabase/migrations/20261203000000_trusted_profiles.sql'));
    await rm(resolve(root, 'supabase/seed-catalog.sql'));
    const result = await verifyDatabaseFiles(root);
    assert.ok(result.issues.some(text => text.includes('trusted_profiles.sql') && text.includes('file mancante')));
    assert.ok(result.issues.some(text => text.includes('seed-catalog.sql') && text.includes('file mancante')));
  });
});

test('Local CI configuration cannot expose private RPC helpers or silently skip the seed', async () => {
  await isolated(async root => {
    const path = resolve(root, 'supabase/config.toml');
    const config = await readFile(path, 'utf8');
    await writeFile(path, config.replace('schemas = ["public"]', 'schemas = ["public", "ironvale_private"]')
      .replace('[db.seed]\nenabled = true', '[db.seed]\nenabled = false'));
    const result = await verifyDatabaseFiles(root);
    assert.ok(result.issues.some(text => text.includes('schemi privati')));
    assert.ok(result.issues.some(text => text.includes('seed locale')));
  });
});

test('Broken JSON Schema references fail preflight instead of waiting for a production save', async () => {
  await isolated(async root => {
    const path = resolve(root, 'supabase/migrations/20261203000000_trusted_profiles.sql');
    await writeFile(path, (await readFile(path, 'utf8')).replace('"$ref":"#/definitions/timestamp"', '"$ref":"#/definitions/nonexistent"'));
    const result = await verifyDatabaseFiles(root);
    assert.ok(result.issues.some(text => text.includes('riferimento non risolto #/definitions/nonexistent')));
  });
});
