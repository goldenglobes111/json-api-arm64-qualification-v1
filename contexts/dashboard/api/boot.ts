import { Hono } from "hono";
import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import type { HttpBindings } from "@hono/node-server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "./router";
import { createContext } from "./context";
import { env } from "./lib/env";
import { adminAuthHeader } from "./lib/adminAuthHeader";
import { getRateLimitConfig, rateLimitMiddleware } from "./lib/ratelimit";
import { getRedisHealth } from "./lib/redis";
import { toHttpError } from "./lib/httpError";
import { bodyLimit } from "./lib/bodyLimit";
import { createRequestLogger } from "./lib/requestLogging";
import { getClientIp } from "./lib/ratelimit/ipUtils";
import { VALID_RESOURCES, writeRestResource } from "./jsonServerRouter";
import type { Context } from "hono";
import { serveStaticFiles } from "./lib/vite";
import { getDb } from "./queries/connection";
import { sql } from "drizzle-orm";
import fs from "fs";
import path from "path";

export function contextClientIp(c: Context): string {
  return getClientIp(c, env.trustedProxyCidrs);
}

type Resource = (typeof VALID_RESOURCES)[number];

interface ResourceHandler {
  list: (input: Record<string, unknown>) => Promise<unknown>;
  getById: (input: { id: number }) => Promise<unknown>;
  delete: (input: { id: number }) => Promise<boolean>;
}

function createJsonCaller(c: Context) {
  return appRouter.createCaller({
    req: c.req.raw,
    resHeaders: new Headers(),
    clientIp: contextClientIp(c),
  });
}

function paginationParam(value: string | undefined): number | undefined {
  if (value === undefined || value === "") return undefined;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid pagination parameter" });
  }
  return Number(value);
}

async function resourceBody(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "JSON body must be an object" });
  }
  return body as Record<string, unknown>;
}

function getJsonCaller(c: Context) {
  const caller = createJsonCaller(c);
  const handlers: Record<Resource, ResourceHandler> = {
    users: caller.json.users as unknown as ResourceHandler,
    posts: caller.json.posts as unknown as ResourceHandler,
    comments: caller.json.comments as unknown as ResourceHandler,
    albums: caller.json.albums as unknown as ResourceHandler,
    photos: caller.json.photos as unknown as ResourceHandler,
    todos: caller.json.todos as unknown as ResourceHandler,
  };
  return {
    list: (resource: Resource, filters: Record<string, string>) =>
      handlers[resource].list({
        filters,
        sort: filters._sort,
        order: filters._order,
        limit: paginationParam(filters._limit),
        page: paginationParam(filters._page),
        start: paginationParam(filters._start),
        end: paginationParam(filters._end),
        q: filters.q,
      }),
    getById: (resource: Resource, id: number) => handlers[resource].getById({ id }),
    delete: (resource: Resource, id: number) => handlers[resource].delete({ id }),
  };
}

const app = new Hono<{ Bindings: HttpBindings }>();

// Global middleware
app.use(createRequestLogger(env.httpLogEnabled));
app.use(
  cors({
    origin: env.corsOriginList,
    credentials: true,
  })
);

app.use(bodyLimit({ maxBytes: 50 * 1024 * 1024 }));

// Rate limiting for all API routes
app.use("/api/*", rateLimitMiddleware);

// Only the public header name is exposed; never return credentials.
app.get("/api/config", c => {
  c.header("Cache-Control", "no-store");
  return c.json({ adminAuthHeader });
});

// Health check
const startTime = Date.now();

app.get("/api/health", async c => {
  c.header("Cache-Control", "no-store");
  const [redis, rateLimit] = await Promise.all([getRedisHealth(), getRateLimitConfig()]);
  try {
    const db = getDb();
    await db.run(sql`SELECT 1`);
    return c.json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      uptime: Math.floor((Date.now() - startTime) / 1000),
      db: "connected",
      redis,
      rateLimit,
    });
  } catch {
    return c.json(
      {
        status: "unhealthy",
        timestamp: new Date().toISOString(),
        uptime: Math.floor((Date.now() - startTime) / 1000),
        db: "disconnected",
        redis,
        rateLimit,
      },
      503
    );
  }
});

// tRPC handler
app.use("/api/trpc/*", async c => {
  const clientIp = contextClientIp(c);

  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext: async opts => ({
      ...(await createContext(opts)),
      clientIp,
    }),
  });
});

// Admin REST routes — thin HTTP adapter wrapping admin tRPC procedures
function getAdminCaller(c: Context) {
  return createJsonCaller(c).admin;
}

async function adminCall(
  c: Context,
  fn: (admin: ReturnType<typeof getAdminCaller>) => Promise<Response>
): Promise<Response> {
  try {
    const admin = getAdminCaller(c);
    return await fn(admin);
  } catch (err) {
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
}

app.post("/api/admin/auth/login", async c => {
  return adminCall(c, async admin => {
    const result = await admin.auth.login(await c.req.json());
    return c.json(result);
  });
});

app.get("/api/admin/settings", async c => {
  return adminCall(c, async admin => {
    const result = await admin.settings.list();
    return c.json(result);
  });
});

app.get("/api/admin/settings/:key", async c => {
  return adminCall(c, async admin => {
    const result = await admin.settings.getByKey({ key: c.req.param("key") });
    if (result === null) return c.json({ error: "Not found" }, 404);
    return c.json(result);
  });
});

app.put("/api/admin/settings/:key", async c => {
  return adminCall(c, async admin => {
    const { value, force } = await c.req.json();
    const result = await admin.settings.update({
      key: c.req.param("key"),
      value,
      force,
    });
    return c.json(result);
  });
});

app.post("/api/admin/settings/reset/:key", async c => {
  return adminCall(c, async admin => {
    const result = await admin.settings.reset({ key: c.req.param("key") });
    return c.json(result);
  });
});

app.post("/api/admin/data/seed", async c => {
  return adminCall(c, async admin => {
    const result = await admin.data.seed();
    return c.json(result);
  });
});

app.post("/api/admin/data/reset", async c => {
  return adminCall(c, async admin => {
    const result = await admin.data.resetDatabase();
    return c.json(result);
  });
});

// REST API compatibility routes (mimic json-server style REST endpoints)
function validateResource(resource: string): resource is Resource {
  return (VALID_RESOURCES as readonly string[]).includes(resource);
}

app.get("/api/counts", async c => {
  const caller = createJsonCaller(c);
  const result = await caller.json.getCounts();
  return c.json(result);
});

app.get("/api/feature-cards", async c => {
  const caller = createJsonCaller(c);
  const result = await caller.json.getFeatureCards();
  return c.json(result);
});

app.get("/api/:resource", async c => {
  try {
    const resource = c.req.param("resource");
    if (!validateResource(resource)) return c.json({ error: "Resource not found" }, 404);

    const api = getJsonCaller(c);
    const result = await api.list(resource, c.req.query());
    return c.json(result);
  } catch (err) {
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
});

app.get("/api/:resource/:id", async c => {
  try {
    const resource = c.req.param("resource");
    const id = /^-?\d+$/.test(c.req.param("id")) ? Number(c.req.param("id")) : NaN;
    if (!validateResource(resource) || !Number.isSafeInteger(id)) return c.json({ error: "Not found" }, 404);

    const api = getJsonCaller(c);
    const result = await api.getById(resource, id);
    if (!result) return c.json({ error: "Not found" }, 404);
    return c.json(result);
  } catch (err) {
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
});

const nestedResources: Record<string, Partial<Record<Resource, string>>> = {
  users: { posts: "userId", albums: "userId", todos: "userId" },
  posts: { comments: "postId" },
  albums: { photos: "albumId" },
};

app.get("/api/:resource/:id/:child", async c => {
  try {
    const parent = c.req.param("resource");
    const child = c.req.param("child");
    const rawId = c.req.param("id");
    const id = /^-?\d+$/.test(rawId) ? Number(rawId) : NaN;
    const foreignKey =
      validateResource(parent) && validateResource(child) ? nestedResources[parent]?.[child] : undefined;
    if (!validateResource(parent) || !validateResource(child) || !foreignKey || !Number.isSafeInteger(id))
      return c.json({ error: "Not found" }, 404);
    if (!(await getJsonCaller(c).getById(parent, id))) return c.json({ error: "Not found" }, 404);
    const filters = c.req.query();
    const supplied = filters[foreignKey];
    if (supplied !== undefined && (!/^-?\d+$/.test(supplied) || Number(supplied) !== id))
      return c.json({ data: [], total: 0 });
    return c.json(await getJsonCaller(c).list(child, { ...filters, [foreignKey]: String(id) }));
  } catch (err) {
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
});

app.post("/api/:resource", async c => {
  try {
    const resource = c.req.param("resource");
    if (!validateResource(resource)) return c.json({ error: "Resource not found" }, 404);

    const result = await writeRestResource(resource, await resourceBody(c));
    return c.json(result, 201);
  } catch (err) {
    if (err instanceof ZodError || (err instanceof TRPCError && err.cause instanceof ZodError))
      return c.json({ error: "Invalid resource fields" }, 422);
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
});

app.put("/api/:resource/:id", async c => {
  try {
    const resource = c.req.param("resource");
    const id = /^-?\d+$/.test(c.req.param("id")) ? Number(c.req.param("id")) : NaN;
    if (!validateResource(resource) || !Number.isSafeInteger(id)) return c.json({ error: "Not found" }, 404);

    const result = await writeRestResource(resource, await resourceBody(c), id, true);
    if (!result) return c.json({ error: "Not found" }, 404);
    return c.json(result);
  } catch (err) {
    if (err instanceof ZodError || (err instanceof TRPCError && err.cause instanceof ZodError))
      return c.json({ error: "Invalid resource fields" }, 422);
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
});

app.patch("/api/:resource/:id", async c => {
  try {
    const resource = c.req.param("resource");
    const id = /^-?\d+$/.test(c.req.param("id")) ? Number(c.req.param("id")) : NaN;
    if (!validateResource(resource) || !Number.isSafeInteger(id)) return c.json({ error: "Not found" }, 404);

    const result = await writeRestResource(resource, await resourceBody(c), id);
    if (!result) return c.json({ error: "Not found" }, 404);
    return c.json(result);
  } catch (err) {
    if (err instanceof ZodError || (err instanceof TRPCError && err.cause instanceof ZodError))
      return c.json({ error: "Invalid resource fields" }, 422);
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
});

app.delete("/api/:resource/:id", async c => {
  try {
    const resource = c.req.param("resource");
    const id = /^-?\d+$/.test(c.req.param("id")) ? Number(c.req.param("id")) : NaN;
    if (!validateResource(resource) || !Number.isSafeInteger(id)) return c.json({ error: "Not found" }, 404);

    const api = getJsonCaller(c);
    if (!(await api.delete(resource, id))) return c.json({ error: "Not found" }, 404);
    return c.json({});
  } catch (err) {
    const { status, body } = toHttpError(err);
    return c.json(body, status as import("hono/utils/http-status").ContentfulStatusCode);
  }
});

app.all("/api/*", c => c.json({ error: "Not Found" }, 404));

export default app;

const isMainModule = process.argv[1] && import.meta.url === new URL(process.argv[1], "file://").href;

if (isMainModule || env.isProduction) {
  if (fs.existsSync(path.resolve(import.meta.dirname, "../dist/public"))) {
    serveStaticFiles(app);
  }

  const port = parseInt(process.env.PORT || "3000");
  serve({ fetch: app.fetch, port }, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}
