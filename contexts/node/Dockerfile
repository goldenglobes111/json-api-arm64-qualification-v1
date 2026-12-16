# =========================
# Builder
# =========================
FROM node:25-alpine AS builder

RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package.json yarn.lock ./

RUN yarn install --frozen-lockfile

# =========================
# Runtime
# =========================
FROM node:25-alpine

LABEL org.opencontainers.image.title="Nodejs JSON API Server"
LABEL org.opencontainers.image.description="Node.js REST API with SQLite, optional Redis rate limiting, and admin endpoints"
LABEL org.opencontainers.image.source="https://github.com/dangkhoa2016/Nodejs-JSON-API-Server"
LABEL org.opencontainers.image.licenses="MIT"

WORKDIR /app

# Create non-root user
RUN apk add --no-cache redis tini && addgroup -S app && adduser -S app -G app

# Copy dependencies
COPY --from=builder /app/node_modules ./node_modules

# Copy application source
COPY --chown=app:app . .

# Prepare runtime directories
RUN mkdir -p /app/storage \
    && chmod +x /app/docker-entrypoint.sh \
    && chown -R app:app /app/storage

COPY docker-redis-run.sh /usr/local/bin/docker-redis-run.sh
RUN chmod +x /usr/local/bin/docker-redis-run.sh

USER app

ENV NODE_ENV=production \
    DB_PATH=/app/storage/data.db \
    PORT=7860 \
    RATE_LIMIT_ENABLED=true \
    LOCAL_REDIS_ENABLED=true

EXPOSE 7860

VOLUME ["/app/storage"]

ENTRYPOINT ["/sbin/tini", "--", "/app/docker-entrypoint.sh"]

CMD ["node", "bin/start.js"]
