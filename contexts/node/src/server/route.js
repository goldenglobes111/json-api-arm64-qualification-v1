'use strict';

const {
  maxBodySize,
  adminKey,
  adminAuthHeader = 'Authorization',
  sensitiveKeys,
} = require('../config');
const argon2 = require('argon2');
const db = require('../db');
const { WRITE_COLS } = require('../db/resource-fields');
const { seed } = require('../db/seed');
const { SETTING_DEFS } = require('../db/seed-settings');
const { runtimeConfig } = require('../config/runtime-config');

const authHeader = adminAuthHeader.toLowerCase();
const corsHeaders =
  authHeader === 'authorization'
    ? 'Content-Type, Authorization'
    : 'Content-Type, Authorization, ' + adminAuthHeader;

const PUBLIC_TABLES = ['users', 'posts', 'comments', 'albums', 'photos', 'todos'];

module.exports = function createRouter(rateLimiter, faviconIco, faviconPng, redis) {
  function json(res, status, data) {
    const body = JSON.stringify(data);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': corsHeaders,
      'X-Powered-By': 'json-api-server/1.0',
    });
    res.end(body);
  }

  function notFound(res, msg = 'Not Found') {
    json(res, 404, { error: msg });
  }

  function badRequest(res, msg = 'Bad Request') {
    json(res, 400, { error: msg });
  }

  const BODY_TOO_LARGE = Symbol('BODY_TOO_LARGE');

  function readBody(req, res) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (chunk) => {
        if (size > maxBodySize) return;
        const bytes = Buffer.from(chunk);
        size += bytes.length;
        if (size > maxBodySize) {
          json(res, 413, {
            error: 'Request body too large',
            message: `Body exceeds ${maxBodySize} bytes limit`,
          });
          reject(BODY_TOO_LARGE);
        } else {
          chunks.push(bytes);
        }
      });
      req.on('end', () => {
        try {
          resolve(size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined);
        } catch (_) {
          reject(new Error('Invalid JSON'));
        }
      });
      req.on('error', reject);
    });
  }

  async function readBodySafe(req, res) {
    try {
      const body = await readBody(req, res);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        badRequest(res, 'Request body must be a JSON object');
        return null;
      }
      return body;
    } catch (e) {
      if (e !== BODY_TOO_LARGE) badRequest(res, 'Invalid JSON body');
    }
    return null;
  }

  function parseRoute(pathname) {
    const parts = pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts[0] !== 'api') return null;
    parts.shift();

    const [table, rawId, nestedResource] = parts;
    const id = rawId ? Number(rawId) : null;

    if (!PUBLIC_TABLES.includes(table)) return null;
    if (rawId && (!/^-?\d+$/.test(rawId) || !Number.isSafeInteger(id))) return { invalidId: true };

    return { table, id, sub: nestedResource };
  }

  const NESTED = {
    users: { posts: 'userId', albums: 'userId', todos: 'userId' },
    posts: { comments: 'postId' },
    albums: { photos: 'albumId' },
  };

  async function handleGET(req, res, route, query) {
    const { table, id, sub: nestedResource } = route;

    for (const param of ['_page', '_limit', '_start', '_end']) {
      if (query[param] !== undefined) {
        if (query[param] === '') {
          delete query[param];
        } else {
          const parameterValue = Number(query[param]);
          if (
            !/^\d+$/.test(query[param]) ||
            !Number.isSafeInteger(parameterValue) ||
            parameterValue < 0
          ) {
            return badRequest(res, `Invalid ${param}: must be a non-negative integer`);
          }
          if ((param === '_page' || param === '_limit') && parameterValue < 1) {
            return badRequest(res, `Invalid ${param}: must be a positive integer`);
          }
        }
      }
    }

    if (
      query._start !== undefined &&
      query._end !== undefined &&
      Number(query._end) < Number(query._start)
    ) {
      return badRequest(res, 'Invalid range: _end must be >= _start');
    }

    if (id !== null && nestedResource) {
      const parentExists = db.getOne(table, id);
      if (!parentExists) return notFound(res);

      const foreignKeyMap = NESTED[table] || {};
      if (!foreignKeyMap[nestedResource])
        return notFound(res, `No nested route '${nestedResource}' under '${table}'`);

      const results = db.listAll(nestedResource, query, { [foreignKeyMap[nestedResource]]: id });
      return json(res, 200, results);
    }

    if (id !== null) {
      const row = db.getOne(table, id);
      return row ? json(res, 200, row) : notFound(res);
    }

    const rows = db.listAll(table, query);
    json(res, 200, rows);
  }

  function validateResourceBody(res, table, body) {
    for (const [key, value] of Object.entries(body)) {
      let valid = WRITE_COLS[table].includes(key);
      if (valid && value !== null) {
        if (key === 'id' || /Id$/.test(key)) valid = Number.isSafeInteger(value);
        else if (key === 'completed') valid = typeof value === 'boolean';
        else if (key === 'address' || key === 'company')
          valid = typeof value === 'string' || (typeof value === 'object' && !Array.isArray(value));
        else valid = typeof value === 'string';
      }
      if (!valid || (key === 'completed' && value === null)) {
        json(res, 422, { error: 'Invalid resource field', field: key });
        return false;
      }
    }
    return true;
  }

  function writeError(res, err) {
    if (err.code === 'ERR_SQLITE_ERROR' && (err.errcode & 255) === 19) {
      return json(res, 409, { error: 'Resource conflict' });
    }
    throw err;
  }

  async function handlePOST(req, res, route) {
    const { table } = route;
    const body = await readBodySafe(req, res);
    if (body === null) return;

    if (!validateResourceBody(res, table, body)) return;
    if (body.id === null || body.id === undefined) delete body.id;

    try {
      const created = db.insertOne(table, body);
      json(res, 201, created);
    } catch (e) {
      writeError(res, e);
    }
  }

  async function handlePUT(req, res, route) {
    const { table, id } = route;
    if (id === null) return badRequest(res, 'PUT requires an id');

    const body = await readBodySafe(req, res);
    if (body === null) return;

    if (!validateResourceBody(res, table, body)) return;
    try {
      const updated = db.updateOne(table, id, body, true);
      updated ? json(res, 200, updated) : notFound(res);
    } catch (err) {
      writeError(res, err);
    }
  }

  async function handlePATCH(req, res, route) {
    const { table, id } = route;
    if (id === null) return badRequest(res, 'PATCH requires an id');

    const body = await readBodySafe(req, res);
    if (body === null) return;

    if (!validateResourceBody(res, table, body)) return;
    try {
      const updated = db.updateOne(table, id, body, false);
      updated ? json(res, 200, updated) : notFound(res);
    } catch (err) {
      writeError(res, err);
    }
  }

  function handleDELETE(_req, res, route) {
    const { table, id } = route;
    if (id === null) return badRequest(res, 'DELETE requires an id');

    const deleted = db.deleteOne(table, id);
    deleted ? json(res, 200, {}) : notFound(res);
  }

  function handleHealth(res) {
    json(res, 200, {
      status: 'ok',
      redis: redis.connected ? 'connected' : 'disconnected',
      tables: db.TABLES,
      rateLimit: {
        enabled: runtimeConfig.get('rateLimitEnabled'),
        max: runtimeConfig.get('rateLimitMax'),
        windowMs: runtimeConfig.get('rateLimitWindowMs'),
      },
    });
  }

  const authCache = new Map();
  const AUTH_CACHE_TTL_MS = 5_000;

  function getCachedAuth(token) {
    const entry = authCache.get(token);
    if (entry && Date.now() - entry.ts < AUTH_CACHE_TTL_MS) {
      return entry.valid;
    }
    authCache.delete(token);
    return undefined;
  }

  function setCachedAuth(token, valid) {
    if (authCache.size > 1000) {
      const cutoff = Date.now() - AUTH_CACHE_TTL_MS;
      for (const [key, entry] of authCache) {
        if (entry.ts < cutoff) authCache.delete(key);
      }
    }
    authCache.set(token, { valid, ts: Date.now() });
  }

  function resetAuthCache() {
    authCache.clear();
  }

  async function checkAdminAuth(req) {
    if (!adminKey) return false;
    const auth = req.headers[authHeader] || '';
    const token =
      typeof auth !== 'string'
        ? ''
        : authHeader === 'authorization'
          ? auth.match(/^Bearer\s+(.+)$/i)?.[1]
          : auth;
    if (token) {
      const cached = getCachedAuth(token);
      if (cached !== undefined) return cached;
      try {
        const d = db.getWrappedDb();
        const row = d.prepare('SELECT value FROM settings WHERE key = ?').get('ADMIN_KEY');
        if (row) {
          const valid = await argon2.verify(row.value, token);
          setCachedAuth(token, valid);
          return valid;
        } else {
          return false;
        }
      } catch {
        setCachedAuth(token, false);
        return false;
      }
    } else {
      return false;
    }
  }

  async function handleAdmin(req, res, pathname, method) {
    if (!(await checkAdminAuth(req))) {
      return json(res, 401, { error: 'Unauthorized' });
    }

    if (pathname === '/api/admin/settings' && method === 'GET') {
      const rows = db
        .listAll('settings')
        .map((r) => (sensitiveKeys.includes(r.key) ? { ...r, value: '***' } : r));
      return json(res, 200, rows);
    }

    const settingsMatch = pathname.match(/^\/api\/admin\/settings\/(.+)$/);
    if (settingsMatch && method === 'PATCH') {
      return await handleAdminPatchSetting(req, res, settingsMatch[1]);
    }

    if (pathname === '/api/admin/reset-database' && method === 'POST') {
      return await handleAdminResetDatabase(req, res);
    }

    return notFound(res, `Unknown admin route: ${pathname}`);
  }

  const RATE_LIMIT_SETTINGS = new Set([
    'RATE_LIMIT_ENABLED',
    'RATE_LIMIT_MAX',
    'RATE_LIMIT_WINDOW_MS',
  ]);

  const REDIS_SETTINGS = new Set([
    'REDIS_HOST',
    'REDIS_PORT',
    'REDIS_DB',
    'REDIS_PASSWORD',
    'REDIS_URL',
  ]);

  function applyRateLimitUpdate(settingKey, value) {
    const updates = {};
    switch (settingKey) {
      case 'RATE_LIMIT_ENABLED': {
        const enabled = value !== 'false' && value !== false;
        updates.enabled = enabled;
        runtimeConfig.set('rateLimitEnabled', enabled);
        break;
      }
      case 'RATE_LIMIT_MAX': {
        const max = Number(value);
        updates.max = max;
        runtimeConfig.set('rateLimitMax', max);
        break;
      }
      case 'RATE_LIMIT_WINDOW_MS': {
        const windowMs = Number(value);
        updates.windowMs = windowMs;
        runtimeConfig.set('rateLimitWindowMs', windowMs);
        runtimeConfig.set('rateLimitWindowSec', Math.ceil(windowMs / 1000));
        break;
      }
    }
    rateLimiter.updateConfig(updates);
  }

  async function applyRedisUpdate() {
    const d = db.getWrappedDb();
    const rows = d
      .prepare('SELECT key, value FROM settings WHERE key IN (?, ?, ?, ?, ?)')
      .all('REDIS_URL', 'REDIS_HOST', 'REDIS_PORT', 'REDIS_DB', 'REDIS_PASSWORD');

    const settings = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }

    const opts = settings.REDIS_URL
      ? { url: settings.REDIS_URL }
      : {
          host: settings.REDIS_HOST || '127.0.0.1',
          port: parseInt(settings.REDIS_PORT || '6379', 10),
          db: parseInt(settings.REDIS_DB || '0', 10),
          password: settings.REDIS_PASSWORD || undefined,
        };

    await redis.reconnect(opts);
  }

  async function applyRuntimeUpdate(settingKey, value) {
    if (RATE_LIMIT_SETTINGS.has(settingKey)) {
      applyRateLimitUpdate(settingKey, value);
    } else if (REDIS_SETTINGS.has(settingKey)) {
      await applyRedisUpdate();
    } else if (settingKey === 'DEFAULT_PAGE_SIZE') {
      runtimeConfig.set('defaultPageSize', Number(value));
    } else if (settingKey === 'DEBUG_SQL') {
      runtimeConfig.set('debugSql', String(value).toLowerCase() === 'true');
    }
  }

  async function handleAdminPatchSetting(req, res, settingKey) {
    const body = await readBodySafe(req, res);
    if (body === null) return;

    if (body.value === undefined) {
      return badRequest(res, 'Missing "value" in request body');
    }
    if (body.value === null || typeof body.value === 'object') {
      return badRequest(res, 'Setting value must be a string or number');
    }

    if (
      ['DEFAULT_PAGE_SIZE', 'RATE_LIMIT_MAX', 'RATE_LIMIT_WINDOW_MS'].includes(settingKey) &&
      (!/^\d+$/.test(String(body.value)) ||
        !Number.isSafeInteger(Number(body.value)) ||
        Number(body.value) < 1)
    ) {
      return badRequest(res, settingKey + ' must be a positive integer');
    }
    if (['DEBUG_SQL', 'RATE_LIMIT_ENABLED'].includes(settingKey)) {
      if (!['true', 'false'].includes(String(body.value).toLowerCase()))
        return badRequest(res, settingKey + ' must be true or false');
      body.value = String(body.value).toLowerCase();
    }
    const d = db.getWrappedDb();
    const existing = d.prepare('SELECT * FROM settings WHERE key = ?').get(settingKey);

    /* v8 ignore next */ if (!existing) {
      const settingDefinition = SETTING_DEFS.find((s) => s.key === settingKey);
      /* v8 ignore next */ if (!settingDefinition)
        return notFound(res, `Setting '${settingKey}' not found`);
      const valueToStore = settingKey === 'ADMIN_KEY' ? await argon2.hash(body.value) : body.value;
      d.prepare(
        `INSERT INTO settings (key, value, description, updated_at) VALUES (?, ?, ?, datetime('now'))`,
      ).run(settingKey, valueToStore, settingDefinition.description);
      const created = d.prepare('SELECT * FROM settings WHERE key = ?').get(settingKey);
      applyRuntimeUpdate(settingKey, body.value).catch((err) => {
        console.error('[Runtime] Failed to apply setting:', err.message);
      });
      return json(res, 201, created);
    }

    const valueToStore = settingKey === 'ADMIN_KEY' ? await argon2.hash(body.value) : body.value;
    d.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = ?`).run(
      valueToStore,
      settingKey,
    );
    const updated = d.prepare('SELECT * FROM settings WHERE key = ?').get(settingKey);
    applyRuntimeUpdate(settingKey, body.value).catch((err) => {
      console.error('[Runtime] Failed to apply setting:', err.message);
    });
    json(res, 200, updated);
  }

  let resetLock = Promise.resolve();
  const RESET_LOCK_TIMEOUT_MS = 30_000;

  async function withResetLock(fn) {
    let release;
    let timer;
    const prev = resetLock;
    resetLock = new Promise((resolve) => {
      release = resolve;
    });
    await prev;
    timer = setTimeout(release, RESET_LOCK_TIMEOUT_MS);
    try {
      return await fn();
    } finally {
      clearTimeout(timer);
      release();
    }
  }

  async function handleAdminResetDatabase(req, res) {
    const body = await readBodySafe(req, res);
    if (body === null) {
      return;
    } else if (body.confirm !== true) {
      return badRequest(res, 'Reset requires confirm: true in request body');
    }
    await withResetLock(async () => {
      const d = db.getWrappedDb();
      d.exec('BEGIN');
      try {
        const deleteOrder = ['photos', 'comments', 'albums', 'posts', 'todos', 'users'];
        for (const table of deleteOrder) {
          d.prepare(`DELETE FROM ${table}`).run();
        }
        if (
          d
            .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'")
            .get()
        ) {
          d.exec('DELETE FROM sqlite_sequence');
        }
        const fetchFn = async (url) => {
          const response = await globalThis.fetch(url);
          return response.json();
        };
        await seed({ database: d, fetch: fetchFn, runMigrate: false, skipTransaction: true });
        d.exec('COMMIT');
        json(res, 200, { message: 'Database reset and re-seeded successfully' });
      } catch (error) {
        d.exec('ROLLBACK');
        throw error;
      }
    });
  }

  async function requestHandler(req, res) {
    const parsed = new URL(req.url, 'http://localhost');
    const pathname =
      parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
    const query = Object.fromEntries(parsed.searchParams);
    const method = req.method.toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': corsHeaders,
      });
      return res.end();
    } else if (pathname === '/health' || pathname === '/api/health') {
      return handleHealth(res);
    }

    if (pathname === '/' || pathname === '/api') {
      return json(res, 200, {
        message: 'Nodejs JSON API Server — JSONPlaceholder-compatible REST API',
        version: '1.0.0',
        endpoints: PUBLIC_TABLES.map((t) => `/api/${t}`),
        docs: 'GET /health for server status',
      });
    }

    if (pathname === '/favicon.ico') {
      res.writeHead(200, { 'Content-Type': 'image/x-icon' });
      return res.end(faviconIco);
    }

    if (pathname === '/favicon.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      return res.end(faviconPng);
    }

    await new Promise((resolve) => {
      rateLimiter(req, res, resolve);
    });
    /* v8 ignore next */ if (res.writableEnded) return;

    if (pathname.startsWith('/api/admin/')) {
      try {
        return await handleAdmin(req, res, pathname, method);
      } catch (err) {
        console.error('[Error]', err);
        return json(res, 500, { error: 'Internal Server Error', message: err.message });
      }
    }

    const route = parseRoute(pathname);
    /* v8 ignore next */ if (!route) return notFound(res, `Unknown route: ${pathname}`);
    /* v8 ignore next */ if (route.invalidId) return badRequest(res, 'Invalid ID format');

    try {
      switch (method) {
        case 'GET':
          return await handleGET(req, res, route, query);
        case 'POST':
          return await handlePOST(req, res, route);
        case 'PUT':
          return await handlePUT(req, res, route);
        case 'PATCH':
          return await handlePATCH(req, res, route);
        case 'DELETE':
          return handleDELETE(req, res, route);
        default:
          return json(res, 405, { error: `Method ${method} not allowed` });
      }
    } catch (err) {
      console.error('[Error]', err);
      json(res, 500, { error: 'Internal Server Error', message: err.message });
    }
  }

  return { requestHandler, resetAuthCache };
};
