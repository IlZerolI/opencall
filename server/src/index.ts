import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { config } from './config.ts';
import { getDb } from './db.ts';
import { createApp } from './app.ts';
import { purgeExpiredSessions } from './auth.ts';
import { seedIfEmpty } from './seed.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

const MAX_BODY_BYTES = 6 * 1024 * 1024;

function serveStatic(req: Request, res: http.ServerResponse, pathname: string): boolean {
  if (!fs.existsSync(config.webDist)) return false;
  const safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(config.webDist, safePath === '/' ? 'index.html' : safePath);
  if (!filePath.startsWith(config.webDist)) return false;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback for client-side routes.
    if (path.extname(pathname)) return false;
    filePath = path.join(config.webDist, 'index.html');
    if (!fs.existsSync(filePath)) return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const headers: Record<string, string> = {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  };
  if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  } else {
    headers['Cache-Control'] = 'no-cache';
  }
  headers['Referrer-Policy'] = 'strict-origin-when-cross-origin';
  headers['Content-Security-Policy'] =
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
  return true;
}

async function main(): Promise<void> {
  const db = getDb();
  purgeExpiredSessions(db);
  await seedIfEmpty(db);

  const app = createApp(db);

  const server = http.createServer(async (nodeReq, nodeRes) => {
    const started = Date.now();
    const url = `http://${nodeReq.headers.host ?? `${config.host}:${config.port}`}${nodeReq.url ?? '/'}`;

    try {
      const pathname = new URL(url).pathname;
      if (!pathname.startsWith('/api/')) {
        const method = (nodeReq.method ?? 'GET').toUpperCase();
        if ((method === 'GET' || method === 'HEAD') && serveStatic(new Request(url), nodeRes, pathname)) {
          return;
        }
      }

      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of nodeReq) {
        size += (chunk as Buffer).length;
        if (size > MAX_BODY_BYTES) {
          nodeRes.writeHead(413, { 'content-type': 'application/json' });
          nodeRes.end(JSON.stringify({ error: { code: 'too_large', message: 'Request body too large.' } }));
          return;
        }
        chunks.push(chunk as Buffer);
      }
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const method = (nodeReq.method ?? 'GET').toUpperCase();
      const init: RequestInit = {
        method,
        headers: nodeReq.headers as Record<string, string>,
      };
      if (body && !['GET', 'HEAD'].includes(method)) {
        init.body = new Uint8Array(body);
      }
      const request = new Request(url, init);
      const ip = nodeReq.socket.remoteAddress ?? 'unknown';
      const response = await app(request, ip);

      const headers: Record<string, string | string[]> = {};
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() !== 'set-cookie') headers[key] = value;
      });
      const cookies = response.headers.getSetCookie?.() ?? [];
      if (cookies.length) headers['set-cookie'] = cookies;
      nodeRes.writeHead(response.status, headers);
      if (!response.body) {
        nodeRes.end();
        return;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      nodeRes.end(buffer);
    } catch (err) {
      console.error('[opencall] request failed', err);
      if (!nodeRes.headersSent) {
        nodeRes.writeHead(500, { 'content-type': 'application/json' });
      }
      nodeRes.end(
        JSON.stringify({ error: { code: 'internal_error', message: 'Something went wrong.' } }),
      );
    } finally {
      if (process.env.LOG_REQUESTS === 'true') {
        console.log(`${nodeReq.method} ${nodeReq.url} ${Date.now() - started}ms`);
      }
    }
  });

  server.listen(config.port, config.host, () => {
    console.log(`\n  OPENCALL API  →  http://${config.host}:${config.port}`);
    console.log(`  Database      →  ${config.databasePath}`);
    console.log(`  AI assist     →  ${config.ai.apiKey ? 'configured (optional second pass)' : 'not configured (deterministic extraction only)'}`);
    if (!fs.existsSync(config.webDist)) {
      console.log('  Frontend      →  run `npm run dev` for the Vite dev server, or `npm run build` to serve it from here.\n');
    } else {
      console.log('  Frontend      →  serving web/dist\n');
    }
  });

  const shutdown = () => {
    console.log('\n[opencall] shutting down');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void Readable; // keep import for stream types
main().catch((err) => {
  console.error('[opencall] failed to start:', err);
  process.exit(1);
});
