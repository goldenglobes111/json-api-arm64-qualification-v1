import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { createRequestLogger } from "../lib/requestLogging";

afterEach(() => vi.restoreAllMocks());

describe("HTTP request logging", () => {
  it.each([200, 201, 404, 429, 500])("logs HTTP %i without query, headers or body", async status => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const app = new Hono();
    app.use(createRequestLogger());
    app.post("/example", c => c.text("response", status as ContentfulStatusCode));
    const response = await app.request("/example?token=query-marker", {
      method: "POST",
      headers: { Authorization: "header-marker" },
      body: "body-marker",
    });
    expect(response.status).toBe(status);
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0][0]);
    const entry = JSON.parse(line);
    expect(entry).toEqual({
      event: "http_request",
      method: "POST",
      path: "/example",
      status,
      duration_ms: expect.any(Number),
    });
    expect(entry.duration_ms).toBeGreaterThanOrEqual(0);
    expect(line).not.toContain("marker");
  });

  it("can be disabled without changing the response", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const app = new Hono();
    app.use(createRequestLogger(false));
    app.get("/health", c => c.text("ok"));
    expect(await (await app.request("/health")).text()).toBe("ok");
    expect(log).not.toHaveBeenCalled();
  });

  it("logs an unhandled route error as 500", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const app = new Hono();
    app.use(createRequestLogger(true));
    app.onError((_err, c) => c.text("error", 500));
    app.get("/error", () => {
      throw new Error("fixture");
    });
    expect((await app.request("/error")).status).toBe(500);
    expect(JSON.parse(String(log.mock.calls[0][0])).status).toBe(500);
  });
});
