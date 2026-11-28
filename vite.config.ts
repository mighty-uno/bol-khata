import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function readEnvKey(keyName: string): string {
  if (process.env[keyName]) return process.env[keyName]!;
  const candidates = [
    path.resolve(process.cwd(), 'src/.env'),
    path.resolve(process.cwd(), '.env'),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf-8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (k === keyName && v) return v;
    }
  }
  return '';
}

/**
 * Server-side Vite middleware that proxies Text-to-JSON requests to Groq's
 * OpenAI-compatible Chat Completions API using `openai/gpt-oss-20b`.
 * Reads `LLM_API_KEY` from `src/.env` or `.env` so the key is never exposed to the browser.
 */
function groqProxyPlugin(): Plugin {
  return {
    name: 'bol-khata-groq-proxy',
    configureServer(server) {
      server.middlewares.use('/api/groq-extract', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }

        const apiKey = readEnvKey('LLM_API_KEY') || readEnvKey('GROQ_API_KEY');
        if (!apiKey) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'LLM_API_KEY not found in src/.env or .env' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const rawBody = Buffer.concat(chunks).toString('utf-8');

          const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: rawBody,
          });

          const text = await groqRes.text();
          res.statusCode = groqRes.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(text);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Failed to reach Groq API',
            }),
          );
        }
      });

      // Server-side proxy for Groq Whisper Large v3 Audio Transcriptions (multipart/form-data)
      server.middlewares.use('/api/groq-stt', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }

        const apiKey = readEnvKey('LLM_API_KEY') || readEnvKey('GROQ_API_KEY');
        if (!apiKey) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'LLM_API_KEY not found in src/.env or .env' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const bodyBuffer = Buffer.concat(chunks);
          const contentType = req.headers['content-type'] ?? 'multipart/form-data';

          const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': contentType,
            },
            body: bodyBuffer,
          });

          const text = await groqRes.text();
          res.statusCode = groqRes.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(text);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Failed to reach Groq Whisper API',
            }),
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), groqProxyPlugin()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
