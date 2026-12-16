import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../lib/env", () => ({
  env: {
    rateLimitEnabled: true,
    rateLimitWindowMs: 60000,
    rateLimitMaxRequests: 3,
    redisEnabled: true,
    cacheEnabled: false,
  },
}));

const mockRedisInstance = {
  eval: vi.fn(),
};

vi.mock("../lib/redis", () => ({
  getRedis: () => mockRedisInstance,
}));

import { createRateLimiter, checkRedis, getCircuitBreaker, resetCircuitBreaker, resetMemStore } from "../lib/ratelimit";

function createMockContext(ip: string, opts: { path?: string; method?: string } = {}) {
  return {
    req: {
      header: (name: string) => (name === "x-forwarded-for" ? ip : null),
      raw: new Request("http://test.com"),
      path: opts.path || "/test",
      method: opts.method || "GET",
    },
    env: { incoming: { socket: { remoteAddress: "127.0.0.1" } } },
    header: vi.fn(),
    json: vi.fn().mockReturnValue({} as any),
    body: vi.fn(),
    newResponse: vi.fn(),
    set: vi.fn(),
    get: vi.fn(),
    res: new Response(),
    event: {} as any,
    executionCtx: {} as any,
    var: {},
    pretty: vi.fn(),
    redirect: vi.fn(),
    notFound: vi.fn(),
  } as any;
}

describe("Rate Limiter Middleware - Redis mode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCircuitBreaker();
    resetMemStore();
  });

  describe("checkRedis", () => {
    it("should call redis.eval with ioredis Lua eval signature", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 60, 0, 0]);
      await checkRedis(mockRedisInstance, "203.0.113.1", 100, 60);
      expect(mockRedisInstance.eval).toHaveBeenCalledWith(
        expect.stringContaining("INCR"),
        3,
        "rl:203.0.113.1",
        "rl:block:203.0.113.1",
        "rl:violation:203.0.113.1",
        100,
        60
      );
    });

    it("should throw on malformed Lua response", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce(null);
      await expect(checkRedis(mockRedisInstance, "127.0.0.1", 100, 60)).rejects.toThrow(
        "Redis rate-limit check failed"
      );
    });

    it("should throw on Lua response with wrong length", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([1]);
      await expect(checkRedis(mockRedisInstance, "127.0.0.1", 100, 60)).rejects.toThrow(
        "Redis rate-limit check failed"
      );
    });

    it("should throw on non-finite Redis response values", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([NaN, 99, 60, 0, 0]);
      await expect(checkRedis(mockRedisInstance, "127.0.0.1", 100, 60)).rejects.toThrow(
        "Redis rate-limit check failed"
      );
    });

    it("should throw on negative Redis response values", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([-1, 0, -1, 0, 0]);
      await expect(checkRedis(mockRedisInstance, "127.0.0.1", 100, 60)).rejects.toThrow(
        "Redis rate-limit check failed"
      );
    });

    it("should handle zero TTL as the current time", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 0, 0, 0]);
      const info = await checkRedis(mockRedisInstance, "127.0.0.1", 100, 60);
      expect(info.count).toBe(1);
      expect(info.reset).toBeGreaterThan(0);
    });

    it("should use Lua TTL on first hit", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 60, 0, 0]);
      const info = await checkRedis(mockRedisInstance, "127.0.0.1", 100, 60);
      expect(info.count).toBe(1);
      expect(info.reset).toBe(Math.floor(Date.now() / 1000) + 60);
    });

    it("should return info when not rate limited", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 60, 0, 0]);
      const info = await checkRedis(mockRedisInstance, "127.0.0.1", 100, 60);
      expect(info.count).toBe(1);
      expect(info.remaining).toBe(99);
      expect(info.limited).toBe(false);
    });

    it("should return info when rate limited", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([101, 0, 300, 300, 1]);
      const info = await checkRedis(mockRedisInstance, "127.0.0.1", 100, 60);
      expect(info.limited).toBe(true);
      expect(info.retryAfter).toBe(300);
    });

    it("should throw when circuit breaker is open", async () => {
      const cb = getCircuitBreaker();
      cb.isOpen = true;
      cb.lastFailure = Date.now();
      await expect(checkRedis(mockRedisInstance, "127.0.0.1", 100, 60)).rejects.toThrow(/Circuit breaker open/);
    });

    it("should reset circuit breaker after timeout", async () => {
      const cb = getCircuitBreaker();
      cb.isOpen = true;
      cb.lastFailure = Date.now() - 60000;
      cb.failureCount = 5;
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 60, 0, 0]);
      const info = await checkRedis(mockRedisInstance, "127.0.0.1", 100, 60);
      expect(cb.isOpen).toBe(false);
      expect(cb.failureCount).toBe(0);
      expect(info.limited).toBe(false);
    });

    it("should reset failure count on success", async () => {
      const cb = getCircuitBreaker();
      cb.failureCount = 2;
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 60, 0, 0]);
      await checkRedis(mockRedisInstance, "127.0.0.1", 100, 60);
      expect(cb.failureCount).toBe(0);
    });

    it("should not replay after an ambiguous Redis failure", async () => {
      mockRedisInstance.eval.mockRejectedValue(new Error("Permanent error"));
      await expect(checkRedis(mockRedisInstance, "127.0.0.1", 100, 60)).rejects.toThrow(
        /Redis rate-limit check failed/
      );
      expect(mockRedisInstance.eval).toHaveBeenCalledTimes(1);
    });

    it("should open circuit breaker after 3 failures", async () => {
      mockRedisInstance.eval.mockRejectedValue(new Error("err"));
      for (let i = 0; i < 3; i++) {
        await expect(checkRedis(mockRedisInstance, "127.0.0.1", 100, 60)).rejects.toThrow(
          "Redis rate-limit check failed"
        );
      }
      expect(mockRedisInstance.eval).toHaveBeenCalledTimes(3);
      const cb = getCircuitBreaker();
      expect(cb.isOpen).toBe(true);
      expect(cb.failureCount).toBe(3);
    });

    it("handles concurrent requests atomically", async () => {
      const concurrent = 20;
      const max = 10;

      let callCount = 0;
      mockRedisInstance.eval = vi.fn().mockImplementation(() => {
        callCount++;
        return [
          callCount,
          Math.max(0, max - callCount),
          callCount > max ? 300 : 60,
          callCount > max ? 300 : 0,
          Number(callCount > max),
        ];
      });

      const promises = Array.from({ length: concurrent }, () => checkRedis(mockRedisInstance, `127.0.0.1`, max, 60));

      const results = await Promise.allSettled(promises);

      const limited = results.filter(r => r.status === "fulfilled" && r.value.limited).length;
      const allowed = results.filter(r => r.status === "fulfilled" && !r.value.limited).length;

      expect(limited).toBe(concurrent - max);
      expect(allowed).toBe(max);
      expect(callCount).toBe(concurrent);
    });
  });

  describe("createRateLimiter with Redis", () => {
    it("should allow first request under limit", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 60, 0, 0]);
      const limiter = createRateLimiter({ max: 100 });
      const c = createMockContext("1.1.1.1");
      const next = vi.fn();
      await limiter(c, next);
      expect(c.header).toHaveBeenCalledWith("X-RateLimit-Remaining", "99");
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("should allow request under limit", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([2, 1, 55, 0, 0]);
      const limiter = createRateLimiter({ max: 3 });
      const c = createMockContext("2.2.2.2");
      const next = vi.fn();
      await limiter(c, next);
      expect(c.header).toHaveBeenCalledWith("X-RateLimit-Remaining", "1");
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("should reject request exceeding rate limit", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([4, 0, 300, 300, 1]);
      const limiter = createRateLimiter({ max: 3 });
      const c = createMockContext("3.3.3.3");
      const next = vi.fn();
      await limiter(c, next);
      expect(next).not.toHaveBeenCalled();
      expect(c.json).toHaveBeenCalledWith(expect.objectContaining({ error: "Too many requests" }), 429);
    });

    it("should set X-RateLimit-Store to redis", async () => {
      mockRedisInstance.eval.mockResolvedValueOnce([1, 99, 60, 0, 0]);
      const limiter = createRateLimiter();
      const c = createMockContext("4.4.4.4");
      await limiter(c, vi.fn());
      expect(c.header).toHaveBeenCalledWith("X-RateLimit-Store", "redis");
    });

    it("should fall back to memory on Redis error", async () => {
      mockRedisInstance.eval.mockRejectedValue(new Error("Redis down"));
      const logger = { warn: vi.fn(), error: vi.fn() };
      const limiter = createRateLimiter({ max: 100, logger: logger as any });
      const c = createMockContext("5.5.5.5");
      const next = vi.fn();
      await limiter(c, next);
      expect(logger.error).toHaveBeenCalledWith("Redis error, falling back to memory", "Redis rate-limit check failed");
      expect(c.header).toHaveBeenCalledWith("X-RateLimit-Remaining", "99");
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("should hit rate limit in fallback after repeated Redis errors", async () => {
      mockRedisInstance.eval.mockRejectedValue(new Error("Redis error"));
      const limiter = createRateLimiter({ max: 2 });

      const makeReq = async () => {
        const c = createMockContext("6.6.6.6");
        const next = vi.fn();
        await limiter(c, next);
        return { c, next };
      };

      const r1 = await makeReq();
      expect(r1.c.header).toHaveBeenCalledWith("X-RateLimit-Remaining", "1");
      expect(r1.next).toHaveBeenCalled();

      const r2 = await makeReq();
      expect(r2.c.header).toHaveBeenCalledWith("X-RateLimit-Remaining", "0");
      expect(r2.next).toHaveBeenCalled();

      const r3 = await makeReq();
      expect(r3.next).not.toHaveBeenCalled();
      expect(r3.c.json).toHaveBeenCalledWith(expect.objectContaining({ error: "Too many requests" }), 429);
    });
  });

  it("accepts an eval-only Redis dependency", async () => {
    const redis = {
      eval: vi.fn().mockResolvedValueOnce([1, 9, 60, 0, 0]),
    };

    const result = await checkRedis(redis, "203.0.113.10", 10, 60);

    expect(result).toMatchObject({
      count: 1,
      remaining: 9,
      limited: false,
    });
  });
});
