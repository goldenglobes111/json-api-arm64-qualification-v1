'use strict';

const path = require('path');

require('./load-env').loadEnv();

/* v8 ignore start — config defaults evaluated at load time, covered by integration tests */
const PORT = parseInt(process.env.PORT || '3000', 10);

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'storage', 'data.db');

const REDIS_URL = process.env.REDIS_URL || null;
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_DB = parseInt(process.env.REDIS_DB || '0', 10);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD;

const redisOptions = REDIS_URL
  ? { url: REDIS_URL }
  : { host: REDIS_HOST, port: REDIS_PORT, db: REDIS_DB, password: REDIS_PASSWORD };

const DEBUG_SQL_STR = process.env.DEBUG_SQL || 'false';
const DEBUG_SQL = DEBUG_SQL_STR === 'true';

const RATE_LIMIT_ENABLED_STR = process.env.RATE_LIMIT_ENABLED || 'true';
const RATE_LIMIT_ENABLED = RATE_LIMIT_ENABLED_STR !== 'false';
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || '100', 10);
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10);
const RATE_LIMIT_WINDOW_SEC = Math.ceil(RATE_LIMIT_WINDOW_MS / 1000);

const ADMIN_KEY = process.env.ADMIN_KEY || '';
const DEFAULT_MAX_BODY_SIZE = 1048576;
const parsedMaxBodySize = parseInt(process.env.MAX_BODY_SIZE || String(DEFAULT_MAX_BODY_SIZE), 10);
const MAX_BODY_SIZE =
  isNaN(parsedMaxBodySize) || parsedMaxBodySize < 1 ? DEFAULT_MAX_BODY_SIZE : parsedMaxBodySize;
const DEFAULT_PAGE_SIZE = Math.max(1, parseInt(process.env.DEFAULT_PAGE_SIZE || '10', 10) || 10);
const MAX_PAGE_SIZE = Math.max(1, parseInt(process.env.MAX_PAGE_SIZE || '100', 10) || 100);
/* v8 ignore stop */

const ADMIN_AUTH_HEADER = process.env.HEADER_ADMIN_AUTHENTICATION || 'Authorization';
if (
  !/^[A-Za-z]/.test(ADMIN_AUTH_HEADER) ||
  /[^A-Za-z0-9-]/.test(ADMIN_AUTH_HEADER) ||
  /^(?:accept|accept-encoding|access-control-.*|connection|content-.*|cookie|host|origin|referer|sec-.*|proxy-.*|transfer-encoding|upgrade|user-agent|te|trailer|expect|date|dnt|keep-alive|via|set-cookie|range|x-http-method-override|x-http-method|x-method-override|x-forwarded-.*|forwarded|x-real-ip)$/i.test(
    ADMIN_AUTH_HEADER,
  )
) {
  throw new Error('Invalid HEADER_ADMIN_AUTHENTICATION');
}

const SENSITIVE_KEYS = ['REDIS_PASSWORD', 'REDIS_URL', 'ADMIN_KEY'];

const { runtimeConfig } = require('./runtime-config');
runtimeConfig.set('rateLimitEnabled', RATE_LIMIT_ENABLED);
runtimeConfig.set('rateLimitMax', RATE_LIMIT_MAX);
runtimeConfig.set('rateLimitWindowMs', RATE_LIMIT_WINDOW_MS);
runtimeConfig.set('rateLimitWindowSec', RATE_LIMIT_WINDOW_SEC);
runtimeConfig.set('defaultPageSize', DEFAULT_PAGE_SIZE);
runtimeConfig.set('debugSql', DEBUG_SQL);

module.exports = {
  port: PORT,
  dbPath: DB_PATH,
  dbDebugSql: DEBUG_SQL,
  redisOpts: redisOptions,
  rateLimitEnabled: RATE_LIMIT_ENABLED,
  rateLimitMax: RATE_LIMIT_MAX,
  rateLimitWindowMs: RATE_LIMIT_WINDOW_MS,
  rateLimitWindowSec: RATE_LIMIT_WINDOW_SEC,
  maxBodySize: MAX_BODY_SIZE,
  defaultPageSize: DEFAULT_PAGE_SIZE,
  maxPageSize: MAX_PAGE_SIZE,
  adminKey: ADMIN_KEY,
  adminAuthHeader: ADMIN_AUTH_HEADER,
  sensitiveKeys: SENSITIVE_KEYS,
};
