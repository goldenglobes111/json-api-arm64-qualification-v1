import type { MiddlewareHandler } from "hono";

export function createRequestLogger(enabled = true): MiddlewareHandler {
  return async (c, next) => {
    if (!enabled) {
      await next();
      return;
    }

    const start = performance.now();
    await next();
    console.log(
      JSON.stringify({
        event: "http_request",
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        duration_ms: Number((performance.now() - start).toFixed(2)),
      })
    );
  };
}
