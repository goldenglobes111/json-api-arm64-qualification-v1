import { describe, it, expect, vi, beforeAll } from "vitest";
import { createCallerFactory } from "@trpc/server/unstable-core-do-not-import";
import { createRouter, adminQuery } from "../middleware";
import { createSession } from "../lib/adminAuth";
import { setupTestDatabase, seedTestData } from "./helpers";

vi.mock("../lib/env", () => ({
  env: {
    appSecret: "test-secret",
    isProduction: false,
    databaseUrl: ":memory:",
    redisHost: "localhost",
    redisPort: 6379,
    redisPassword: "",
    redisDb: 0,
    redisEnabled: false,
    rateLimitEnabled: false,
    rateLimitWindowMs: 60000,
    rateLimitMaxRequests: 100,
    cacheEnabled: true,
    cacheTtlSeconds: 300,
    debugSql: false,
  },
}));

beforeAll(async () => {
  await setupTestDatabase();
  await seedTestData();
});

const testRouter = createRouter({
  adminPing: adminQuery.query(() => ({ ok: true })),
});

type TestCtx = { req: Request; resHeaders: Headers };

const createCaller = createCallerFactory<{ ctx: TestCtx; meta: any; errorShape: any; transformer: any }>()(
  testRouter as any
);

describe("adminQuery middleware", () => {
  it("allows request with valid Bearer token", async () => {
    const token = await createSession("admin");
    const ctx = {
      req: new Request("http://localhost", {
        headers: { authorization: `Bearer ${token}` },
      }),
      resHeaders: new Headers(),
    };
    const caller = createCaller(ctx);
    const result = await (caller as any).adminPing();
    expect(result).toEqual({ ok: true });
  });

  it("throws UNAUTHORIZED when no auth header", async () => {
    const ctx = {
      req: new Request("http://localhost"),
      resHeaders: new Headers(),
    };
    const caller = createCaller(ctx);
    await expect((caller as any).adminPing()).rejects.toThrow("Admin authentication required");
  });

  it("throws UNAUTHORIZED when auth header is not Bearer", async () => {
    const ctx = {
      req: new Request("http://localhost", {
        headers: { authorization: "Basic xxx" },
      }),
      resHeaders: new Headers(),
    };
    const caller = createCaller(ctx);
    await expect((caller as any).adminPing()).rejects.toThrow("Admin authentication required");
  });

  it("throws UNAUTHORIZED with invalid Bearer token", async () => {
    const ctx = {
      req: new Request("http://localhost", {
        headers: { authorization: "Bearer invalid-token" },
      }),
      resHeaders: new Headers(),
    };
    const caller = createCaller(ctx);
    await expect((caller as any).adminPing()).rejects.toThrow("Invalid or expired session");
  });
});

describe("dashboard session header", () => {
  it.each(["custom", "gateway", "conflict"])("accepts a valid application session: %s", async mode => {
    const token = await createSession("admin");
    const headers = new Headers({ "X-Dashboard-Session": token });
    if (mode === "gateway") headers.set("Authorization", "Bearer gateway-token");
    if (mode === "conflict") headers.set("Authorization", `Bearer ${await createSession("other")}`);
    const req = new Request("http://localhost", { headers });
    await expect((createCaller({ req, resHeaders: new Headers() }) as any).adminPing()).resolves.toEqual({ ok: true });
  });

  it.each(["", "forged", "a.b, c.d", "a.é", "a.b"])(
    "rejects malformed or forged custom session without Bearer fallback: %j",
    async value => {
      const token = await createSession("admin");
      const req = new Request("http://localhost", {
        headers: { "X-Dashboard-Session": value, Authorization: `Bearer ${token}` },
      });
      await expect((createCaller({ req, resHeaders: new Headers() }) as any).adminPing()).rejects.toThrow(
        "Invalid or expired session"
      );
    }
  );

  it("rejects an expired custom session", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() - 25 * 60 * 60 * 1000);
    const token = await createSession("admin").finally(() => clock.mockRestore());
    const req = new Request("http://localhost", { headers: { "X-Dashboard-Session": token } });
    await expect((createCaller({ req, resHeaders: new Headers() }) as any).adminPing()).rejects.toThrow(
      "Invalid or expired session"
    );
  });
});
