FROM node:26-alpine AS builder
WORKDIR /app

RUN npm install --global corepack && corepack enable

COPY .yarnrc.yml ./
COPY package.json yarn.lock ./
RUN yarn install --immutable

COPY . .
RUN yarn build

FROM node:26-alpine
WORKDIR /app

RUN apk add --no-cache tini redis && \
    addgroup -S app && \
    adduser -S app app

RUN npm install --global corepack && corepack enable

COPY .yarnrc.yml ./
COPY --from=builder /app/yarn.lock ./
COPY --from=builder /app/package.json ./
RUN yarn workspaces focus --all --production && yarn cache clean
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/db ./db
COPY .env.example .env.example

COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

RUN mkdir -p /app/data && chown -R app:app /app

COPY docker-redis-run.sh /usr/local/bin/docker-redis-run.sh
RUN chmod +x /usr/local/bin/docker-redis-run.sh

USER app

ENV NODE_ENV=production
ENV PORT=7860
ENV RATE_LIMIT_ENABLED=true
ENV REDIS_ENABLED=true
ENV REDIS_HOST=127.0.0.1
ENV LOCAL_REDIS_ENABLED=true

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider "http://127.0.0.1:${PORT:-7860}/api/health" || exit 1

LABEL org.opencontainers.image.source="https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI"
LABEL org.opencontainers.image.description="Full-stack CRUD application with REST + tRPC API and Vue 3 dashboard UI"
LABEL org.opencontainers.image.licenses="MIT"
LABEL org.opencontainers.image.version="1.0.0"

ENTRYPOINT ["/sbin/tini", "--", "docker-entrypoint.sh"]
CMD ["node", "dist/boot.js"]
