import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, realpath } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { build } from './build.mjs';
import { DIST, inside } from './lib.mjs';

const args = process.argv.slice(2);
const portArgument = args.find(arg => arg.startsWith('--port='))?.slice(7)
  || (args.includes('--port') ? args[args.indexOf('--port') + 1] : '') || process.env.PORT || '5173';
const port = Number(portArgument);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta non valida.');
if (!args.includes('--dist')) await build();
await stat(resolve(DIST, 'index.html')).catch(() => { throw new Error('dist non disponibile: esegui npm run build.'); });

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2' };

const server = createServer(async (request, response) => {
  const end = (status, message) => { response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(message); };
  if (!['GET', 'HEAD'].includes(request.method)) { response.setHeader('Allow', 'GET, HEAD'); end(405, 'Metodo non consentito.'); return; }
  try {
    const raw = (request.url || '/').split('?')[0];
    let pathname;
    try { pathname = decodeURIComponent(raw); } catch { end(400, 'Percorso non valido.'); return; }
    if (!pathname.startsWith('/') || pathname.includes('\\') || pathname.includes('\0')
      || pathname.split('/').some(part => part === '..' || part.startsWith('.'))) { end(403, 'Percorso non consentito.'); return; }
    let file = resolve(DIST, `.${pathname}`);
    if (!inside(DIST, file)) { end(403, 'Percorso non consentito.'); return; }
    let info = await stat(file);
    if (info.isDirectory()) { file = resolve(file, 'index.html'); info = await stat(file); }
    if (!info.isFile() || !inside(DIST, await realpath(file))) { end(403, 'Percorso non consentito.'); return; }
    response.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Content-Length': info.size,
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    if (request.method === 'HEAD') { response.end(); return; }
    const stream = createReadStream(file);
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  } catch (error) { end(error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 404 : 500, 'Risorsa non disponibile.'); }
});
server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `Porta ${port} già in uso.` : 'Impossibile avviare il server.'); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => console.log(`IRONVALE: http://127.0.0.1:${port}/ — solo dist; Ctrl+C per chiudere.`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
