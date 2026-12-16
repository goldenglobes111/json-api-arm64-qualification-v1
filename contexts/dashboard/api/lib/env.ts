import "dotenv/config";
import crypto from "node:crypto";
import { DEFAULT_DATABASE_URL } from "../../db/config";

function requiredInProduction(name: string, defaultValue: string): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return defaultValue;
}

function optional(name: string, defaultValue: string): string {
  return process.env[name] ?? defaultValue;
}

function optionalInt(name: string, defaultValue: number): number {
  const val = process.env[name];
  if (!val) return defaultValue;
  const parsed = parseInt(val, 10);
  return isNaN(parsed) ? defaultValue : parsed;
}

function optionalBool(name: string, defaultValue: boolean): boolean {
  const val = process.env[name];
  if (!val) return defaultValue;
  return val === "true" || val === "1" || val === "yes";
}

export const env = {
  appSecret: requiredInProduction("APP_SECRET", crypto.randomBytes(32).toString("hex")),
  isProduction: process.env.NODE_ENV === "production",
  databaseUrl: requiredInProduction("DATABASE_URL", DEFAULT_DATABASE_URL),
  // Redis config
  redisHost: optional("REDIS_HOST", "localhost"),
  redisPort: optionalInt("REDIS_PORT", 6379),
  redisPassword: optional("REDIS_PASSWORD", ""),
  redisDb: optionalInt("REDIS_DB", 0),
  redisEnabled: optionalBool("REDIS_ENABLED", false),
  redisUrl: optional("REDIS_URL", ""),
  // Rate limit config
  rateLimitEnabled: optionalBool("RATE_LIMIT_ENABLED", true),
  rateLimitWindowMs: optionalInt("RATE_LIMIT_WINDOW_MS", 60000),
  rateLimitMaxRequests: optionalInt("RATE_LIMIT_MAX_REQUESTS", 100),
  defaultPageSize: Math.max(1, optionalInt("DEFAULT_PAGE_SIZE", 10)),
  maxPageSize: Math.max(1, optionalInt("MAX_PAGE_SIZE", 100)),
  // Cache config
  cacheEnabled: optionalBool("CACHE_ENABLED", false),
  cacheTtlSeconds: optionalInt("CACHE_TTL_SECONDS", 300),
  // Debug
  debugSql: optionalBool("DEBUG_SQL", false),
  httpLogEnabled: optionalBool("HTTP_LOG_ENABLED", true),
  // Security
  corsOrigins: optional("CORS_ORIGINS", "*"),
  corsOriginList: (() => {
    const list = optional("CORS_ORIGINS", "*")
      .split(",")
      .map(origin => origin.trim())
      .filter(Boolean);
    if (process.env.NODE_ENV === "production" && (list.length === 0 || list.includes("*"))) {
      throw new Error(
        "CORS_ORIGINS must contain explicit origins in production. " +
          "Set explicit origins like " +
          '"https://example.com,https://admin.example.com" ' +
          'or "http://localhost:5173,http://localhost:4173" for development.'
      );
    }
    const unique = [...new Set(list)];
    return unique.length === 1 && unique[0] === "*" ? "*" : unique;
  })(),
  trustedProxyCidrs: optional("TRUSTED_PROXY_CIDRS", "127.0.0.1,::1")
    .split(",")
    .map((s: string) => s.trim())
    .filter(Boolean),
};
