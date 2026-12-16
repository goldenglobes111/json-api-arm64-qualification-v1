import { describe, it, expect, vi, beforeEach } from "vitest";

let mockRedisInstance: any;
let mockRedisOptions: any;
let errorHandler: Function;

vi.mock("ioredis", () => ({
  default: function MockRedis(options: any) {
    mockRedisOptions = options;
    const instance = {
      status: "ready",
      ping: vi.fn(),
      get: vi.fn(),
      setex: vi.fn(),
      del: vi.fn(),
      keys: vi.fn(),
      scan: vi.fn().mockResolvedValue(["0", []]),
      on: vi.fn((event: string, handler: Function) => {
        if (event === "error") errorHandler = handler;
        return instance;
      }),
      pipeline: vi.fn(),
      incr: vi.fn(),
    };
    mockRedisInstance = instance;
    return instance;
  },
}));

vi.mock("../lib/env", () => ({
  env: {
    redisEnabled: true,
    cacheTtlSeconds: 60,
    redisHost: "localhost",
    redisPort: 6379,
    redisPassword: "",
    redisDb: 0,
  },
}));

import { getRedis, getRedisHealth, getCache, setCache, deleteCache, invalidateCache } from "../lib/redis";

describe("redis with mocked Redis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getRedis returns a Redis instance", async () => {
    const redis = await getRedis();
    expect(redis).not.toBeNull();
    expect(typeof redis!.get).toBe("function");
  });

  it("reports connected only after a successful PING", async () => {
    await getRedis();
    mockRedisInstance.status = "ready";
    mockRedisInstance.ping.mockResolvedValueOnce("PONG");
    expect(await getRedisHealth()).toBe("connected");
  });

  it("reports disconnected without issuing PING while reconnecting", async () => {
    await getRedis();
    mockRedisInstance.status = "reconnecting";
    expect(await getRedisHealth()).toBe("disconnected");
    expect(mockRedisInstance.ping).not.toHaveBeenCalled();
    mockRedisInstance.status = "ready";
  });

  it("reports disconnected when PING fails", async () => {
    await getRedis();
    mockRedisInstance.ping.mockRejectedValueOnce(new Error("Unavailable"));
    expect(await getRedisHealth()).toBe("disconnected");
  });

  it("bounds the health check when PING does not respond", async () => {
    await getRedis();
    mockRedisInstance.ping.mockImplementationOnce(() => new Promise(() => {}));
    expect(await getRedisHealth()).toBe("disconnected");
  });

  it("getRedis returns the same instance on subsequent calls", async () => {
    const redis1 = await getRedis();
    const redis2 = await getRedis();
    expect(redis1).toBe(redis2);
  });

  it("keeps reconnecting with bounded backoff without replaying commands", async () => {
    await getRedis();
    expect(mockRedisOptions.retryStrategy(4)).toBe(400);
    expect(mockRedisOptions.retryStrategy(100)).toBe(5000);
    expect(mockRedisOptions.maxRetriesPerRequest).toBe(3);
    expect(mockRedisOptions.autoResendUnfulfilledCommands).toBe(false);
    expect(mockRedisOptions.retryStrategy(1)).toBeLessThanOrEqual(1000);
  });

  it("handles Redis connection error events", async () => {
    await getRedis();
    expect(errorHandler).toBeDefined();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorHandler(new Error("Connection refused"));
    expect(warnSpy).toHaveBeenCalledWith("Redis connection error:", "Connection refused");
    warnSpy.mockRestore();
  });

  it("getCache returns cached value", async () => {
    await getRedis();
    mockRedisInstance.get.mockResolvedValueOnce("cached-value");
    const result = await getCache("test-key");
    expect(result).toBe("cached-value");
    expect(mockRedisInstance.get).toHaveBeenCalledWith("test-key");
  });

  it("getCache returns null on error", async () => {
    await getRedis();
    mockRedisInstance.get.mockRejectedValueOnce(new Error("Redis error"));
    const result = await getCache("test-key");
    expect(result).toBeNull();
  });

  it("setCache stores value with ttl", async () => {
    await setCache("test-key", "test-value", 120);
    expect(mockRedisInstance.setex).toHaveBeenCalledWith("test-key", 120, "test-value");
  });

  it("setCache uses default ttl when not provided", async () => {
    await setCache("test-key", "test-value");
    expect(mockRedisInstance.setex).toHaveBeenCalledWith("test-key", 60, "test-value");
  });

  it("setCache ignores errors", async () => {
    mockRedisInstance.setex.mockRejectedValueOnce(new Error("Redis error"));
    await expect(setCache("test-key", "test-value")).resolves.toBeUndefined();
  });

  it("deleteCache deletes key", async () => {
    await deleteCache("test-key");
    expect(mockRedisInstance.del).toHaveBeenCalledWith("test-key");
  });

  it("deleteCache ignores errors", async () => {
    mockRedisInstance.del.mockRejectedValueOnce(new Error("Redis error"));
    await expect(deleteCache("test-key")).resolves.toBeUndefined();
  });

  it("invalidateCache deletes keys matching pattern", async () => {
    mockRedisInstance.scan.mockResolvedValueOnce(["0", ["key1", "key2"]]);
    await invalidateCache("cache:*");
    expect(mockRedisInstance.scan).toHaveBeenCalledWith("0", "MATCH", "cache:*", "COUNT", 100);
    expect(mockRedisInstance.del).toHaveBeenCalledWith("key1", "key2");
  });

  it("invalidateCache does nothing when no keys match", async () => {
    mockRedisInstance.scan.mockResolvedValueOnce(["0", []]);
    await invalidateCache("cache:*");
    expect(mockRedisInstance.scan).toHaveBeenCalledWith("0", "MATCH", "cache:*", "COUNT", 100);
    expect(mockRedisInstance.del).not.toHaveBeenCalled();
  });

  it("invalidateCache ignores errors", async () => {
    mockRedisInstance.scan.mockRejectedValueOnce(new Error("Redis error"));
    await expect(invalidateCache("cache:*")).resolves.toBeUndefined();
  });
});
