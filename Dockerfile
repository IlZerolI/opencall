# OPENCALL — single-process deployment (API + built SPA).
# SQLite lives on a volume; run exactly one container against one database file.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json ./web/
RUN npm ci
COPY tsconfig.json ./
COPY server ./server
COPY web ./web
RUN npm run build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    OPENCALL_PORT=8787 \
    DATABASE_PATH=/app/data/opencall.db
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json ./web/
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/server ./server
COPY --from=build /app/web/dist ./web/dist
RUN mkdir -p /app/data && chown -R node:node /app
USER node
EXPOSE 8787
VOLUME ["/app/data"]
# SESSION_SECRET and APP_ORIGIN must be supplied at run time.
CMD ["sh", "-c", "node server/src/migrate.ts && node server/src/index.ts"]
