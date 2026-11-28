# syntax=docker/dockerfile:1

# ---------- Build stage: type-check + Vite production build ----------
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# ---------- Runtime stage: static files + API proxy, no node_modules ----------
FROM node:24-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0

# Only what the server needs: built SPA, the API handlers it mounts, and the server itself.
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node api ./api
COPY --chown=node:node server ./server
# Marks the folder as ESM so Node loads api/*.ts as modules.
RUN echo '{"type":"module","private":true}' > package.json

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1

# LLM_API_KEY (Groq) must be provided at runtime, e.g. via docker compose env_file.
CMD ["node", "server/index.mjs"]
