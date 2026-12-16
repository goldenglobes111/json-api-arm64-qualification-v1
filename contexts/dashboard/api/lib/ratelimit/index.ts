import type { Context, Next } from "hono";
import type { ClientErrorStatusCode } from "hono/utils/http-status";
import { getDb } from "../../queries/connection";
import { settings } from "@db/schema";
import { inArray } from "drizzle-orm";
import { env } from "../env";
import { getRedis } from "../redis";
import {
  checkCircuitBreaker,
  recordFailure,
  recordSuccess,
  getCircuitBreaker,
  resetCircuitBreaker as resetCB,
} from "./circuitBreaker";
import { createInMemoryStore, triggerCleanup } from "./memStore";
import { getClientIp, getRequestCost, normalizeIp, resolveClientIpFromHeaders } from "./ipUtils";
import { expandIpv6, createCidrMatcher, isTrustedProxy } from "./cidr";

const DEFAULT_WINDOW_MS = 60 * 1000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const BLOCK_DURATIONS_SEC = [300, 1200, 3600];
const VIOLATION_TTL_MS = 14_400_000;

const memStore = createInMemoryStore();

export function cleanupExpiredEntries(): void {
  triggerCleanup(memStore);
}

let cleanupTimer: ReturnType<typeof setInterval> | undefined;

function startCleanup(): void {
  if (!cleanupTimer) cleanupTimer = setInterval(cleanupExpiredEntries, CLEANUP_INTERVAL_MS);
}

function stopCleanup(): void {
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = undefined;
  }
}

function checkInMemoryRateLimit(ip: string, max: number, windowMs: number) {
  const now = Date.now();
  let entry = memStore.get(ip);

  if (!entry || (entry.windowResetAt <= now && entry.blockedUntil <= now && entry.violationResetAt <= now)) {
    entry = {
      count: 0,
      windowResetAt: now + windowMs,
      blockedUntil: 0,
      violationCount: 0,
      violationResetAt: 0,
    };
  }

  if (entry.blockedUntil > now) {
    const blockSec = Math.ceil((entry.blockedUntil - now) / 1000);
    memStore.set(ip, entry);
    return {
      count: entry.count,
      remaining: 0,
      reset: Math.floor(entry.blockedUntil / 1000),
      retryAfter: blockSec,
      limited: true,
      violationCount: entry.violationCount,
    };
  }

  if (entry.windowResetAt <= now) {
    entry.windowResetAt = now + windowMs;
    entry.count = 0;
  }

  entry.count = (entry.count || 0) + 1;
  let limited = false;
  let resetSeconds: number;
  if (entry.count > max) {
    if (entry.violationResetAt <= now) {
      entry.violationCount = 0;
      entry.violationResetAt = now + VIOLATION_TTL_MS;
    }
    entry.violationCount += 1;
    const blockDurationIndex = Math.min(entry.violationCount - 1, BLOCK_DURATIONS_SEC.length - 1);
    const blockSec = BLOCK_DURATIONS_SEC[blockDurationIndex];
    entry.blockedUntil = now + blockSec * 1000;
    entry.windowResetAt = entry.blockedUntil;
    limited = true;
    resetSeconds = Math.ceil(blockSec);
  } else {
    resetSeconds = Math.ceil((entry.windowResetAt - now) / 1000);
  }
  memStore.set(ip, entry);
  return {
    count: entry.count,
    remaining: Math.max(0, max - entry.count),
    reset: Math.floor((limited ? entry.blockedUntil : entry.windowResetAt) / 1000),
    retryAfter: limited ? resetSeconds : 0,
    limited,
    violationCount: entry.violationCount,
  };
}

interface RedisLike {
  eval: (script: string, numkeys: number, ...args: (string | number)[]) => Promise<unknown>;
}

async function checkRedis(redis: RedisLike, ip: string, max: number, windowSec: number) {
  checkCircuitBreaker();

  try {
    const countKey = `rl:${ip}`;
    const luaScript = `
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
    const raw = await redis.eval(luaScript, 3, countKey, `rl:block:${ip}`, `rl:violation:${ip}`, max, windowSec);
    if (!Array.isArray(raw) || raw.length !== 5) throw new Error("Invalid Redis rate-limit response");
    const [count, remaining, ttl, retryAfter, limited] = raw.map(Number);
    if (
      ![count, remaining, ttl, retryAfter].every(n => Number.isSafeInteger(n) && n >= 0) ||
      ![0, 1].includes(limited)
    ) {
      throw new Error("Invalid Redis rate-limit response");
    }
    recordSuccess();
    return {
      count,
      remaining,
      reset: Math.floor(Date.now() / 1000) + ttl,
      retryAfter,
      limited: Boolean(limited),
    };
  } catch (err) {
    // EVAL may already have executed when the connection drops. Never replay it.
    recordFailure();
    throw new Error("Redis rate-limit check failed", { cause: err });
  }
}

function isExemptRoute(
  path: string,
  exemptRoutes: string[] = ["/health", "/api/health", "/status", "/favicon.ico"]
): boolean {
  return exemptRoutes.includes(path);
}

export function createRateLimiter({
  enabled = true,
  max = 100,
  windowMs = DEFAULT_WINDOW_MS,
  exemptRoutes = ["/health", "/api/health", "/status", "/favicon.ico"],
  logger = console,
}: {
  enabled?: boolean;
  max?: number;
  windowMs?: number;
  exemptRoutes?: string[];
  logger?: typeof console;
} = {}) {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));

  if (!enabled)
    return async (_c: Context, next: Next) => {
      await next();
    };

  return async function rateLimiter(c: Context, next: Next) {
    const path = c.req.path;
    if (isExemptRoute(path, exemptRoutes)) {
      await next();
      return;
    }

    const ip = getClientIp(c, env.trustedProxyCidrs);
    if (ip === "unknown") {
      logger.warn("Client IP unavailable; skipping shared rate-limit bucket", { path });
      await next();
      return;
    }
    const cost = getRequestCost(c.req.method);
    const effectiveMax = Math.max(1, Math.floor(max / cost));

    let info;
    let usingRedis = false;
    try {
      const redis = await getRedis();
      if (redis) {
        info = await checkRedis(redis, ip, effectiveMax, windowSec);
        usingRedis = true;
      } else {
        info = checkInMemoryRateLimit(ip, effectiveMax, windowMs);
      }
    } catch (err) {
      logger.error("Redis error, falling back to memory", (err as Error).message);
      info = checkInMemoryRateLimit(ip, effectiveMax, windowMs);
    }

    c.header("X-RateLimit-Limit", String(effectiveMax));
    c.header("X-RateLimit-Remaining", String(info.remaining));
    c.header("X-RateLimit-Reset", String(info.reset));
    c.header("X-RateLimit-Store", usingRedis ? "redis" : "memory");

    if (info.limited) {
      logger.warn("Rate limit exceeded", {
        ip,
        path,
        retryAfter: info.retryAfter,
      });
      c.header("Retry-After", String(info.retryAfter));
      return c.json(
        {
          error: "Too many requests",
          message: `Rate limit exceeded. Max ${max} requests per ${windowSec}s window.`,
          retryAfter: info.retryAfter,
        },
        429 as ClientErrorStatusCode
      );
    }

    await next();
  };
}

let configCache: { enabled: boolean; max: number; windowMs: number } | null = null;
let configCacheTime = 0;
const CONFIG_CACHE_TTL_MS = 10_000;

async function loadDbConfig(): Promise<{
  enabled: boolean;
  max: number;
  windowMs: number;
}> {
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(settings)
      .where(inArray(settings.key, ["RATE_LIMIT_ENABLED", "RATE_LIMIT_MAX_REQUESTS", "RATE_LIMIT_WINDOW_MS"]))
      .all();
    const map: Record<string, string> = {};
    for (const row of rows) map[row.key] = row.value;
    return {
      enabled: map.RATE_LIMIT_ENABLED !== undefined ? map.RATE_LIMIT_ENABLED === "true" : env.rateLimitEnabled,
      max:
        map.RATE_LIMIT_MAX_REQUESTS !== undefined
          ? parseInt(map.RATE_LIMIT_MAX_REQUESTS, 10) || env.rateLimitMaxRequests
          : env.rateLimitMaxRequests,
      windowMs:
        map.RATE_LIMIT_WINDOW_MS !== undefined
          ? parseInt(map.RATE_LIMIT_WINDOW_MS, 10) || env.rateLimitWindowMs
          : env.rateLimitWindowMs,
    };
  } catch {
    return {
      enabled: env.rateLimitEnabled,
      max: env.rateLimitMaxRequests,
      windowMs: env.rateLimitWindowMs,
    };
  }
}

function getCachedConfigSync(): {
  enabled: boolean;
  max: number;
  windowMs: number;
} | null {
  if (configCache && Date.now() - configCacheTime < CONFIG_CACHE_TTL_MS) return configCache;
  return null;
}

export async function getRateLimitConfig(): Promise<{
  enabled: boolean;
  max: number;
  windowMs: number;
}> {
  const cached = getCachedConfigSync();
  if (cached) return cached;
  configCache = await loadDbConfig();
  configCacheTime = Date.now();
  return configCache;
}

export const rateLimitMiddleware = async (c: Context, next: Next) => {
  const rateLimitConfig = await getRateLimitConfig();
  if (!rateLimitConfig.enabled) {
    await next();
    return;
  }
  return createRateLimiter({
    enabled: true,
    max: rateLimitConfig.max,
    windowMs: rateLimitConfig.windowMs,
  })(c, next);
};

export {
  checkInMemoryRateLimit as memFallback,
  checkRedis,
  getClientIp,
  getRequestCost,
  isExemptRoute,
  normalizeIp,
  resolveClientIpFromHeaders,
  expandIpv6,
  createCidrMatcher,
  isTrustedProxy,
  getCircuitBreaker,
  resetCB as resetCircuitBreaker,
  startCleanup,
  stopCleanup,
  triggerCleanup,
};

export function getMemStore() {
  return memStore;
}

export function resetMemStore() {
  memStore.clear();
}

export function resetConfigCache() {
  configCache = null;
  configCacheTime = 0;
}
