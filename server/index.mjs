/**
 * Production server for the Docker image.
 *
 * - Serves the Vite build (`dist/`) with SPA fallback, mirroring `vercel.json` headers.
 * - Mounts the same Web-standard handlers Vercel runs (`api/*.ts`), so the Groq key
 *   (`LLM_API_KEY`) stays server-side. Node >= 23.6 runs the `.ts` files directly
 *   (type stripping), so no extra build step or dependencies are needed.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';
const MAX_BODY_BYTES = 25 * 1024 * 1024;

const API_ROUTES = {
  '/api/groq-extract': (await import('../api/groq-extract.ts')).default,
  '/api/groq-stt': (await import('../api/groq-stt.ts')).default,
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Mic is required for voice entry; camera for Customer View QR scanning.
  'Permissions-Policy': 'microphone=(self), camera=(self)',
};

function cacheHeaders(urlPath) {
  if (urlPath === '/sw.js') {
    return { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Service-Worker-Allowed': '/' };
  }
  if (urlPath === '/manifest.webmanifest') return { 'Cache-Control': 'public, max-age=3600' };
  if (urlPath.startsWith('/assets/')) return { 'Cache-Control': 'public, max-age=31536000, immutable' };
  if (urlPath.endsWith('.html') || urlPath === '/') return { 'Cache-Control': 'no-cache' };
  return { 'Cache-Control': 'public, max-age=3600' };
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('Payload Too Large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function handleApi(handler, req, res) {
  try {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
      method: req.method,
      headers: Object.entries(req.headers).flatMap(([k, v]) =>
        v === undefined ? [] : Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]],
      ),
      body: hasBody ? await readBody(req) : undefined,
    });
    const response = await handler(request);
    res.writeHead(response.status, { ...SECURITY_HEADERS, ...Object.fromEntries(response.headers) });
    if (response.body) {
      Readable.fromWeb(response.body).pipe(res);
    } else {
      res.end();
    }
  } catch (err) {
    const status = err?.status ?? 500;
    res.writeHead(status, { 'Content-Type': 'application/json', ...SECURITY_HEADERS });
    res.end(JSON.stringify({ error: status === 413 ? 'Payload Too Large' : 'Internal Server Error' }));
    if (status === 500) console.error(err);
  }
}

async function resolveStatic(urlPath) {
  // Prevent path traversal: resolve inside DIST only.
  const filePath = path.join(DIST, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(DIST)) return null;
  try {
    const info = await stat(filePath);
    if (info.isFile()) return { filePath, size: info.size };
  } catch {
    // not found
  }
  return null;
}

async function handleStatic(req, res, urlPath) {
  let target = urlPath === '/' ? null : await resolveStatic(urlPath);
  let servedPath = urlPath;

  if (!target) {
    // Missing hashed assets / files with an extension are real 404s; everything else is an SPA route.
    if (urlPath.startsWith('/assets/') || (path.extname(urlPath) && urlPath !== '/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Not Found');
      return;
    }
    target = await resolveStatic('/index.html');
    servedPath = '/index.html';
  }

  if (!target) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Build output missing: run `npm run build`.');
    return;
  }

  res.writeHead(200, {
    'Content-Type': MIME[path.extname(target.filePath)] ?? 'application/octet-stream',
    'Content-Length': target.size,
    ...cacheHeaders(servedPath),
    ...SECURITY_HEADERS,
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(target.filePath).pipe(res);
}

const server = createServer(async (req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (urlPath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
    return;
  }

  const apiHandler = API_ROUTES[urlPath];
  if (apiHandler) {
    await handleApi(apiHandler, req, res);
    return;
  }
  if (urlPath.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json', ...SECURITY_HEADERS });
    res.end(JSON.stringify({ error: 'Not Found' }));
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', ...SECURITY_HEADERS });
    res.end();
    return;
  }
  await handleStatic(req, res, urlPath);
});

server.listen(PORT, HOST, () => {
  const keyStatus = process.env.LLM_API_KEY || process.env.GROQ_API_KEY ? 'set' : 'MISSING (LLM features disabled)';
  console.log(`Bol Khata listening on http://${HOST}:${PORT}  (LLM_API_KEY: ${keyStatus})`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
