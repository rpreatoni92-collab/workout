import { readFile, readdir, mkdir, copyFile } from 'node:fs/promises';
import { dirname, resolve, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { validateCloudConfig, SDK_URL } from '../src/services/cloud.js';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = resolve(ROOT, 'dist');

export function inside(parent, candidate) {
  const path = relative(parent, candidate);
  return path === '' || (!path.startsWith(`..${sep}`) && path !== '..' && !isAbsolute(path));
}

export async function filesIn(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Collegamento simbolico non consentito: ${relative(ROOT, path)}`);
    if (entry.isDirectory()) result.push(...await filesIn(path));
    else if (entry.isFile()) result.push(path);
  }
  return result.sort();
}

export async function copyTree(source, destination) {
  for (const file of await filesIn(source)) {
    const name = relative(source, file);
    if (name.split(sep).some(part => part.startsWith('.') || part === 'node_modules')) continue;
    const target = resolve(destination, name);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(file, target);
  }
}

export async function publicConfig() {
  const values = {};
  for (const file of ['.env', '.env.local']) {
    try { Object.assign(values, parseEnv(await readFile(resolve(ROOT, file), 'utf8'))); }
    catch (error) { if (error.code !== 'ENOENT') throw new Error(`Impossibile leggere ${file}.`); }
  }
  const read = name => String(Object.hasOwn(process.env, name) ? process.env[name] : values[name] || '').trim();
  const config = {
    supabaseUrl: read('PUBLIC_SUPABASE_URL'),
    supabasePublishableKey: read('PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
    appUrl: read('PUBLIC_APP_URL'),
    sdkUrl: SDK_URL
  };
  const errors = validateCloudConfig({ url: config.supabaseUrl, publishableKey: config.supabasePublishableKey, appUrl: config.appUrl });
  if (errors.length) throw new Error(`Configurazione pubblica non valida: ${errors.join(' ')}`);
  return config;
}

export function contentPolicy(config) {
  const connections = ["'self'"];
  if (config.supabaseUrl) {
    const origin = new URL(config.supabaseUrl);
    connections.push(origin.origin, `${origin.protocol === 'https:' ? 'wss:' : 'ws:'}//${origin.host}`);
  }
  return ["default-src 'self'", "script-src 'self' https://cdn.jsdelivr.net", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "font-src 'self'", `connect-src ${connections.join(' ')}`,
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-src 'none'", "worker-src 'self'", "manifest-src 'self'"].join('; ');
}
