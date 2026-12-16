'use strict';

const { BlockList, isIP } = require('node:net');

const DEFAULT_WINDOW_MS = 60 * 1000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const BLOCK_DURATIONS_SEC = [300, 1200, 3600]; // seconds (5m, 20m, 1h)
const BLOCK_TRACKING_KEY_PREFIX = 'rl:block:';
const MAX_MEM_ENTRIES = 10000;

// Circuit breaker for Redis
const circuitBreaker = {
  isOpen: false,
  failureCount: 0,
  lastFailure: 0,
  resetTimeout: 30000, // 30 seconds
};

// Trusted proxies for secure IP extraction (supports CIDR)
const DEFAULT_TRUSTED_PROXIES = ['127.0.0.1', '::1'];

// Request cost multiplier (GET=1, POST=2, DELETE=3)
const REQUEST_COST = {
  GET: 1,
  HEAD: 1,
  POST: 2,
  PUT: 2,
  PATCH: 2,
  DELETE: 3,
};

function isTrustedProxy(
  ip,
  proxies = JSON.parse(process.env.TRUSTED_PROXIES || JSON.stringify(DEFAULT_TRUSTED_PROXIES)),
) {
  const family = isIP(ip || '');
  if (!family) return false;
  const type = family === 4 ? 'ipv4' : 'ipv6';
  return proxies.some((cidr) => {
    try {
      const [address, bits] = cidr.split('/');
      if (isIP(address) !== family) return false;
      if (bits === undefined) return normalizeIp(ip) === normalizeIp(address);
      const block = new BlockList();
      block.addSubnet(address, Number(bits), type);
      return block.check(ip, type);
    } catch {
      return false;
    }
  });
}

// Lua script for atomic rate limiting operations
const RATE_LIMIT_LUA_SCRIPT = `
local countKey = KEYS[1]
local blockKey = KEYS[2]
local violationKey = KEYS[3]
local maxRequests = tonumber(ARGV[1])
local windowSec = tonumber(ARGV[2])
local blockDurations = {300, 1200, 3600}

local blockTTL = redis.call('TTL', blockKey)
if blockTTL > 0 then
  local count = tonumber(redis.call('GET', countKey) or 0)
  return {count, 0, blockTTL, blockTTL, 1}
end

local count = redis.call('INCR', countKey)

if count == 1 then
  redis.call('EXPIRE', countKey, windowSec)
end

if count > maxRequests then
  local violationCount = redis.call('INCR', violationKey)
  if violationCount == 1 then
    redis.call('EXPIRE', violationKey, 14400)  -- 4 hours
  end
  local idx = math.min(violationCount - 1, #blockDurations - 1)
  local blockSec = blockDurations[idx + 1]
  redis.call('SETEX', blockKey, blockSec, 1)
  return {count, 0, blockSec, blockSec, 1}
else
  local ttl = redis.call('TTL', countKey)
  if ttl < 0 then
    ttl = windowSec
  end
  return {count, math.max(0, maxRequests - count), ttl, 0, 0}
end
`;

function createInMemoryStore() {
  const cacheEntries = new Map();
  // simple LRU helper
  function touch(key) {
    const v = cacheEntries.get(key);
    if (!v) return;
    cacheEntries.delete(key);
    cacheEntries.set(key, v);
  }
  function ensureLimit() {
    while (cacheEntries.size > MAX_MEM_ENTRIES) {
      const firstKey = cacheEntries.keys().next().value;
      cacheEntries.delete(firstKey);
    }
  }
  return {
    get: (k) => {
      touch(k);
      return cacheEntries.get(k);
    },
    set: (k, v) => {
      cacheEntries.set(k, v);
      ensureLimit();
    },
    delete: (k) => cacheEntries.delete(k),
    entries: () => cacheEntries.entries(),
    size: () => cacheEntries.size,
  };
}

const memStore = createInMemoryStore();

function triggerCleanup() {
  const now = Date.now();
  for (const [ip, entry] of memStore.entries()) {
    if (entry.resetAt <= now && (entry.violationExpiresAt || 0) <= now) memStore.delete(ip);
  }
}

/* v8 ignore start */
setInterval(() => {
  triggerCleanup();
}, CLEANUP_INTERVAL_MS);
/* v8 ignore stop */

function checkInMemoryRateLimit(ip, max, windowMs) {
  const now = Date.now();
  let entry = memStore.get(ip) || null;

  if (entry && entry.blockedUntil > now) {
    return {
      count: entry.count,
      remaining: 0,
      reset: Math.floor(entry.blockedUntil / 1000),
      retryAfter: Math.ceil((entry.blockedUntil - now) / 1000),
      limited: true,
      violationCount: entry.violationCount,
    };
  }

  if (!entry || entry.resetAt <= now) {
    const activeViolation = entry && entry.violationExpiresAt > now;
    entry = {
      count: 0,
      resetAt: now + windowMs,
      blockedUntil: 0,
      violationCount: activeViolation ? entry.violationCount : 0,
      violationExpiresAt: activeViolation ? entry.violationExpiresAt : 0,
    };
  }

  entry.count += 1;
  const limited = entry.count > max;
  let retryAfter = 0;
  if (limited) {
    if (entry.violationExpiresAt <= now) {
      entry.violationCount = 0;
      entry.violationExpiresAt = now + 14400 * 1000;
    }
    entry.violationCount += 1;
    const blockDurationIndex = Math.min(entry.violationCount - 1, BLOCK_DURATIONS_SEC.length - 1);
    retryAfter = BLOCK_DURATIONS_SEC[blockDurationIndex];
    entry.blockedUntil = now + retryAfter * 1000;
    entry.resetAt = entry.blockedUntil;
  }
  memStore.set(ip, entry);
  return {
    count: entry.count,
    remaining: Math.max(0, max - entry.count),
    reset: Math.floor(entry.resetAt / 1000),
    retryAfter,
    limited,
    violationCount: entry.violationCount,
  };
}

// Normalize IP address (IPv4-mapped IPv6, lowercase, etc.)
function normalizeIp(ip) {
  if (!ip || ip === 'unknown') return 'unknown';

  const lower = ip.toLowerCase();
  if (isIP(lower) !== 6) return lower;
  // WHATWG URL normalizes equivalent IPv6 spellings without provider-specific logic.
  const canonical = new URL(`http://[${lower.split('%')[0]}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(canonical);
  if (mapped) {
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return [high >> 8, high & 255, low >> 8, low & 255].join('.');
  }
  return canonical;
}

// Secure IP extraction with proxy awareness
function getClientIp(req) {
  const peer = normalizeIp(req.socket.remoteAddress);
  if (!isIP(peer)) return 'unknown';
  if (!isTrustedProxy(peer)) return peer;
  const forwardedForHeader = req.headers['x-forwarded-for'] || '';
  const forwardedIpAddresses = forwardedForHeader
    .split(',')
    .map((ip) => normalizeIp(ip.trim()))
    .filter((ip) => isIP(ip));
  if (forwardedForHeader)
    return (
      [...forwardedIpAddresses].reverse().find((ip) => !isTrustedProxy(ip)) ||
      forwardedIpAddresses[0] ||
      peer
    );
  const realIp = normalizeIp(req.headers['x-real-ip']);
  return isIP(realIp) ? realIp : peer;
}

// Request cost multiplier (GET=1, POST=2, DELETE=3)
function getRequestCost(req) {
  return REQUEST_COST[req.method] || 1;
}

async function checkRedis(redis, ip, max, windowSec, retryDelayMs = null) {
  // Circuit breaker check
  if (circuitBreaker.isOpen) {
    if (Date.now() - circuitBreaker.lastFailure > circuitBreaker.resetTimeout) {
      circuitBreaker.isOpen = false;
      circuitBreaker.failureCount = 0;
    } else {
      throw new Error('Circuit breaker open - Redis unavailable');
    }
  }

  let retries = 0;
  const maxRetries = 3;

  while (retries < maxRetries) {
    try {
      const countKey = `rl:${ip}`;
      const blockKey = `${BLOCK_TRACKING_KEY_PREFIX}${ip}`;

      // Execute Lua script for atomic operations
      const result = await redis.eval(
        RATE_LIMIT_LUA_SCRIPT,
        3, // Number of keys
        countKey,
        blockKey,
        `rl:violation:${ip}`,
        max,
        windowSec,
      );

      // Reset failure count on success
      circuitBreaker.failureCount = 0;

      // Parse the result (Lua returns a table with 1-based array indices)
      return {
        count: result[0],
        remaining: result[1],
        reset: Math.floor(Date.now() / 1000) + Number(result[2]),
        retryAfter: result[3],
        limited: Boolean(result[4]),
      };
    } catch {
      retries++;
      circuitBreaker.failureCount++;
      circuitBreaker.lastFailure = Date.now();
      if (circuitBreaker.failureCount >= 3) {
        circuitBreaker.isOpen = true;
      }
      if (retries >= maxRetries) {
        throw new Error('Max retries exceeded');
      }
      // Exponential backoff for retries - use provided delay or default
      /* v8 ignore next */
      const delay = retryDelayMs !== null ? retryDelayMs : 100 * Math.pow(2, retries);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

function isExemptRoute(path, exemptRoutes = ['/health', '/status', '/favicon.ico']) {
  return exemptRoutes.includes(path);
}

function createRateLimiter(redis, options = {}) {
  const config = {
    enabled: true,
    max: 100,
    windowMs: DEFAULT_WINDOW_MS,
    exemptRoutes: ['/health', '/status', '/favicon.ico'],
    logger: console,
    retryDelayMs: null,
  };

  Object.assign(config, options);

  const middleware = async function rateLimiter(req, res, next) {
    if (!config.enabled) return next();

    const { max, windowMs, exemptRoutes, logger, retryDelayMs } = config;
    const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
    const path = req.url ? req.url.split('?')[0] : req.path || '/';
    if (isExemptRoute(path, exemptRoutes)) return next();

    const ip = getClientIp(req);
    const cost = getRequestCost(req);
    const effectiveMax = Math.max(1, Math.floor(max / cost)); // Adjust max based on request cost
    if (!ip || ip === 'unknown') {
      logger.warn('Invalid IP detected', { ip, path });
      return next();
    }

    let info;
    let usingRedis = false;
    try {
      if (redis && redis.connected) {
        info = await checkRedis(redis, ip, effectiveMax, windowSec, retryDelayMs);
        usingRedis = true;
      } else {
        redis?.recover?.();
        info = checkInMemoryRateLimit(ip, effectiveMax, windowMs);
      }
    } catch (err) {
      logger.error('Redis error, falling back to memory', err.message);
      info = checkInMemoryRateLimit(ip, effectiveMax, windowMs);
    }

    // Standard headers
    res.setHeader('X-RateLimit-Limit', String(effectiveMax));
    res.setHeader('X-RateLimit-Remaining', String(info.remaining));
    res.setHeader('X-RateLimit-Reset', String(info.reset)); // epoch seconds
    res.setHeader('X-RateLimit-Store', usingRedis ? 'redis' : 'memory');

    if (info.limited) {
      logger.warn('Rate limit exceeded', { ip, path, retryAfter: info.retryAfter });
      res.setHeader('Retry-After', String(info.retryAfter));
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'Too Many Requests',
          message: `Rate limit exceeded. Max ${max} requests per ${windowSec}s window.`,
          retryAfter: info.retryAfter,
        }),
      );
      return;
    }

    next();
  };

  middleware.updateConfig = (updates) => {
    Object.assign(config, updates);
  };

  return middleware;
}

module.exports = {
  createRateLimiter,
  memFallback: checkInMemoryRateLimit,
  checkRedis,
  getClientIp,
  isTrustedProxy,
  getRequestCost,
  getCircuitBreaker: () => circuitBreaker,
  resetCircuitBreaker: () => {
    circuitBreaker.isOpen = false;
    circuitBreaker.failureCount = 0;
    circuitBreaker.lastFailure = 0;
  },
  getMemStore: () => memStore,
  resetMemStore: () => memStore.entries().forEach(([k]) => memStore.delete(k)),
  triggerCleanup,
};
