import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { hash } from "@node-rs/argon2";
import { TRPCError } from "@trpc/server";
import { z, ZodError } from "zod";

import app, { contextClientIp } from "../boot";
import { getDb } from "../queries/connection";
import { bodyLimit } from "../lib/bodyLimit";
import { setupTestDatabase, seedTestData, clearTestDatabase } from "./helpers";
import { createSession } from "../lib/adminAuth";

vi.mock("../queries/connection", async importOriginal => {
  const mod = await importOriginal<typeof import("../queries/connection")>();
  return { ...mod, getDb: vi.fn(mod.getDb) };
});

type JsonBody = Record<string, unknown> & {
  data: Array<Record<string, unknown>>;
  result: { data: { json: { ok: boolean; ts?: number } } };
};

async function seedAdminCreds() {
  const db = getDb();
  const adminHash = await hash("admin123");
  await db.run(sql`INSERT INTO settings (key, value, type, label, description, "group", is_public) VALUES
    ('ADMIN_USERNAME', 'admin', 'string', 'Admin Username', 'Admin login', 'auth', 0),
    ('ADMIN_PASSWORD_HASH', ${adminHash}, 'string', 'Admin Password Hash', 'Argon2 hash', 'auth', 0)
  `);
}

beforeAll(async () => {
  await setupTestDatabase();
});

beforeEach(async () => {
  await clearTestDatabase();
  await seedTestData();
});

describe("REST API - /api/:resource", () => {
  describe("GET /api/:resource", () => {
    it("lists all resources", async () => {
      const res = await app.request("/api/users");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data).toHaveLength(3);
      expect(body.data[0]).toHaveProperty("id");
      expect(body.data[0]).toHaveProperty("name");
    });

    it("returns 404 for invalid resource", async () => {
      const res = await app.request("/api/invalid");
      expect(res.status).toBe(404);
      const body = (await res.json()) as JsonBody;
      expect(body.error).toBe("Resource not found");
    });

    it("supports _page and _limit pagination", async () => {
      const res = await app.request("/api/users?_page=1&_limit=2");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data).toHaveLength(2);
    });

    it("supports _sort and _order", async () => {
      const res = await app.request("/api/users?_sort=name&_order=asc");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data[0].name).toBe("Clementine Bauch");
      expect(body.data[2].name).toBe("Leanne Graham");
    });

    it("sorts in descending order", async () => {
      const res = await app.request("/api/users?_sort=name&_order=desc");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data[0].name).toBe("Leanne Graham");
    });

    it("sorts without order param", async () => {
      const res = await app.request("/api/users?_sort=name");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data[0].name).toBe("Clementine Bauch");
    });

    it("sorts by non-existent column", async () => {
      const res = await app.request("/api/users?_sort=nonexistent");
      expect(res.status).toBe(200);
      expect(((await res.json()) as JsonBody).data.length).toBe(3);
    });

    it("paginates with limit but no page", async () => {
      const res = await app.request("/api/users?_limit=2");
      expect(res.status).toBe(200);
      expect(((await res.json()) as JsonBody).data).toHaveLength(2);
    });

    it("returns 400 for a non-numeric limit", async () => {
      const res = await app.request("/api/users?_limit=abc");
      expect(res.status).toBe(400);
      const body = (await res.json()) as JsonBody;
      expect(body.message).toBeDefined();
    });

    it("returns empty list for non-matching filter", async () => {
      const res = await app.request("/api/users?name=__NOBODY__");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data).toHaveLength(0);
      expect(body.total).toBe(0);
    });

    it("supports full-text search via q param", async () => {
      const res = await app.request("/api/users?q=Leanne");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data).toHaveLength(1);
      expect(body.data[0].name).toBe("Leanne Graham");
    });

    it("escapes % in q search param", async () => {
      const res = await app.request("/api/users?q=%25");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data).toHaveLength(0);
    });

    it("escapes _ in q search param", async () => {
      const res = await app.request("/api/users?q=_");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data).toHaveLength(0);
    });
  });

  describe("GET /api/:resource/:id", () => {
    it("returns a single resource by id", async () => {
      const res = await app.request("/api/users/1");
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.id).toBe(1);
      expect(body.name).toBe("Leanne Graham");
    });

    it("returns 404 for non-existent id", async () => {
      const res = await app.request("/api/users/9999");
      expect(res.status).toBe(404);
      const body = (await res.json()) as JsonBody;
      expect(body.error).toBe("Not found");
    });

    it("returns 404 for invalid id", async () => {
      const res = await app.request("/api/users/abc");
      expect(res.status).toBe(404);
    });

    it("returns 404 for invalid resource", async () => {
      const res = await app.request("/api/invalid/1");
      expect(res.status).toBe(404);
    });
  });

  describe("POST /api/:resource", () => {
    it("creates a new resource", async () => {
      const res = await app.request("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "New User",
          username: "newuser",
          email: "new@test.com",
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as JsonBody;
      expect(body.id).toBe(4);
      expect(body.name).toBe("New User");
    });

    it("rejects request with body larger than 50MB", async () => {
      const res = await app.request("/api/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": "52428801",
        },
      });
      expect(res.status).toBe(413);
      const body = (await res.json()) as JsonBody;
      expect(body.error).toBe("Request body too large");
    });

    it("returns 404 for invalid resource", async () => {
      const res = await app.request("/api/invalid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "test" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 400 for malformed JSON body", async () => {
      const res = await app.request("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{ not valid json",
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as JsonBody;
      expect(body.message).toBe("Invalid JSON body");
    });
  });

  describe("PUT /api/:resource/:id", () => {
    it("replaces a resource", async () => {
      const res = await app.request("/api/users/1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Updated User",
          email: "updated@test.com",
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.name).toBe("Updated User");
      expect(body.email).toBe("updated@test.com");
      expect(body.username).toBeNull();
    });

    it("returns 404 for non-existent id", async () => {
      const res = await app.request("/api/users/9999", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "test" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 404 for invalid id", async () => {
      const res = await app.request("/api/users/abc", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "test" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 400 for malformed JSON body", async () => {
      const res = await app.request("/api/users/1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: "{ not valid json",
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as JsonBody;
      expect(body.message).toBe("Invalid JSON body");
    });

    it("rejects PUT request with body larger than 50MB", async () => {
      const res = await app.request("/api/users/1", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(51 * 1024 * 1024),
        },
        body: JSON.stringify({ name: "oversized" }),
      });
      expect(res.status).toBe(413);
      const body = (await res.json()) as JsonBody;
      expect(body.error).toBe("Request body too large");
    });
  });

  describe("PATCH /api/:resource/:id", () => {
    it("partially updates a resource", async () => {
      const res = await app.request("/api/users/1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: "new-phone-number" }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.phone).toBe("new-phone-number");
      expect(body.name).toBe("Leanne Graham");
    });

    it("returns 404 for non-existent id", async () => {
      const res = await app.request("/api/users/9999", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "test" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 404 for invalid id", async () => {
      const res = await app.request("/api/users/abc", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "test" }),
      });
      expect(res.status).toBe(404);
    });

    it("returns 400 for malformed JSON body", async () => {
      const res = await app.request("/api/users/1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: "{ not valid json",
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as JsonBody;
      expect(body.message).toBe("Invalid JSON body");
    });

    it("rejects PATCH request with body larger than 50MB", async () => {
      const res = await app.request("/api/users/1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(51 * 1024 * 1024),
        },
        body: JSON.stringify({ name: "oversized" }),
      });
      expect(res.status).toBe(413);
      const body = (await res.json()) as JsonBody;
      expect(body.error).toBe("Request body too large");
    });
  });

  describe("DELETE /api/:resource/:id", () => {
    it("deletes a resource", async () => {
      const res = await app.request("/api/users/1", { method: "DELETE" });
      expect(res.status).toBe(200);

      const checkRes = await app.request("/api/users/1");
      expect(checkRes.status).toBe(404);
    });

    it("returns 404 for non-existent id", async () => {
      const res = await app.request("/api/users/9999", { method: "DELETE" });
      expect(res.status).toBe(404);
    });

    it("returns 404 for invalid id", async () => {
      const res = await app.request("/api/users/abc", { method: "DELETE" });
      expect(res.status).toBe(404);
    });
  });

  describe("all /api/* fallback", () => {
    it("returns 404 for unsupported methods on /api/:resource", async () => {
      const res = await app.request("/api/unknown", { method: "PATCH" });
      expect(res.status).toBe(404);
    });
  });

  describe("POST /api/:resource body size limit", () => {
    it("returns 413 for request body larger than 50MB", async () => {
      const res = await app.request("/api/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(51 * 1024 * 1024),
        },
        body: JSON.stringify({ name: "oversized" }),
      });
      expect(res.status).toBe(413);
      const body = (await res.json()) as JsonBody;
      expect(body.error).toBe("Request body too large");
    });

    it("passes when Content-Length is within limit", async () => {
      const res = await app.request("/api/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": "100",
        },
        body: JSON.stringify({ name: "small" }),
      });
      expect(res.status).toBe(201);
    });
  });
});

describe("admin REST error", () => {
  it("returns 401 for unauthorized request to protected route", async () => {
    const res = await app.request("/api/admin/data/seed", { method: "POST" });
    expect(res.status).toBe(401);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
  });

  it("returns 401 with invalid token", async () => {
    const res = await app.request("/api/admin/data/seed", {
      method: "POST",
      headers: { authorization: "Bearer invalid-token" },
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
  });

  it("returns 400 for invalid input on login", async () => {
    const res = await app.request("/api/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
  });

  it("does not leak internal error details", async () => {
    const res = await app.request("/api/admin/data/seed", { method: "POST" });
    const body = (await res.json()) as JsonBody;
    const text = JSON.stringify(body);
    expect(text).not.toContain("TRPCError");
    expect(text).not.toContain("UNAUTHORIZED");
  });
});

describe("Admin REST routes", () => {
  it("POST /api/admin/auth/login returns not-configured when no admin creds", async () => {
    const res = await app.request("/api/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "admin" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body).toMatchObject({
      ok: false,
      message: "Admin credentials not configured",
    });
  });

  it("GET /api/admin/settings returns empty array when no data", async () => {
    const res = await app.request("/api/admin/settings");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(Array.isArray(body)).toBe(true);
  });

  it("GET /api/admin/settings/:key returns 404 for non-existent key", async () => {
    const res = await app.request("/api/admin/settings/NONEXISTENT_KEY");
    expect(res.status).toBe(404);
    const body = (await res.json()) as JsonBody;
    expect(body.error).toBe("Not found");
  });

  it("PUT /api/admin/settings/:key returns unauthorized without auth", async () => {
    const res = await app.request("/api/admin/settings/TEST_KEY", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "test" }),
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
  });

  it("POST /api/admin/settings/reset/:key returns unauthorized without auth", async () => {
    const res = await app.request("/api/admin/settings/reset/TEST_KEY", {
      method: "POST",
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
  });

  it("POST /api/admin/data/seed returns unauthorized without auth", async () => {
    const res = await app.request("/api/admin/data/seed", { method: "POST" });
    expect(res.status).toBe(401);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
  });

  it("POST /api/admin/data/reset returns unauthorized without auth", async () => {
    const res = await app.request("/api/admin/data/reset", { method: "POST" });
    expect(res.status).toBe(401);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
  });

  it("POST /api/admin/data/seed with valid token succeeds", async () => {
    await seedAdminCreds();
    const token = await createSession("admin");
    const res = await app.request("/api/admin/data/seed", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(true);
  }, 30000);

  it("POST /api/admin/data/reset with valid token succeeds", async () => {
    await seedAdminCreds();
    const token = await createSession("admin");
    const res = await app.request("/api/admin/data/reset", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(true);
  });

  it("GET /api/admin/settings/:key returns setting when it exists", async () => {
    const db = getDb();
    await db.run(sql`INSERT INTO settings (key, value, type, label, description, "group", is_public)
      VALUES ('SITE_NAME', 'My Site', 'string', 'Site Name', 'Site name', 'general', 1)`);
    const res = await app.request("/api/admin/settings/SITE_NAME");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.key).toBe("SITE_NAME");
    expect(body.value).toBe("My Site");
  });

  it("PUT /api/admin/settings/:key with valid token updates a setting", async () => {
    await seedAdminCreds();
    const token = await createSession("admin");
    const db = getDb();
    await db.run(sql`INSERT INTO settings (key, value, type, label, description, "group", is_public)
      VALUES ('TEST_SETTING', 'initial', 'string', 'Test', 'Test setting', 'general', 0)`);

    const res = await app.request("/api/admin/settings/TEST_SETTING", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ value: "updated" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(true);
  });

  it("PUT /api/admin/settings/:key rejects all-asterisk values without force", async () => {
    await seedAdminCreds();
    const token = await createSession("admin");
    const db = getDb();
    await db.run(sql`INSERT INTO settings (key, value, type, label, description, "group", is_public)
      VALUES ('AST_TEST', 'initial', 'string', 'Test', 'Test setting', 'general', 0)`);

    const res = await app.request("/api/admin/settings/AST_TEST", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ value: "***" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(false);
    expect(body.message).toContain("all asterisks");
  });

  it("PUT /api/admin/settings/:key allows all-asterisk values with force", async () => {
    await seedAdminCreds();
    const token = await createSession("admin");
    const db = getDb();
    await db.run(sql`INSERT INTO settings (key, value, type, label, description, "group", is_public)
      VALUES ('FORCE_TEST', 'initial', 'string', 'Test', 'Test setting', 'general', 0)`);

    const res = await app.request("/api/admin/settings/FORCE_TEST", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ value: "***", force: true }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(true);
  });

  it("POST /api/admin/settings/reset/:key with valid token resets a setting", async () => {
    await seedAdminCreds();
    const token = await createSession("admin");
    const db = getDb();
    await db.run(sql`INSERT INTO settings (key, value, type, label, description, "group", is_public)
      VALUES ('DEBUG_SQL', '0', 'string', 'Debug SQL', 'Debug SQL queries', 'general', 0)`);

    const res = await app.request("/api/admin/settings/reset/DEBUG_SQL", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.ok).toBe(true);
  });

  it("GET /api/counts returns counts", async () => {
    const res = await app.request("/api/counts");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body).toHaveProperty("users");
    expect(body).toHaveProperty("posts");
    expect(body).toHaveProperty("comments");
    expect(body).toHaveProperty("albums");
    expect(body).toHaveProperty("photos");
    expect(body).toHaveProperty("todos");
  });

  it("GET /api/feature-cards returns feature cards", async () => {
    const res = await app.request("/api/feature-cards");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(Array.isArray(body)).toBe(true);
  });
});

describe("REST API - multiple resources", () => {
  it("handles posts resource", async () => {
    const res = await app.request("/api/posts");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(3);
  });

  it("handles comments resource", async () => {
    const res = await app.request("/api/comments");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(2);
  });

  it("handles albums resource", async () => {
    const res = await app.request("/api/albums");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(2);
  });

  it("handles photos resource", async () => {
    const res = await app.request("/api/photos");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(2);
  });

  it("handles todos resource", async () => {
    const res = await app.request("/api/todos");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(3);
  });

  it("filters posts by userId", async () => {
    const res = await app.request("/api/posts?userId=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(2);
  });

  it("filters todos by completed status (0/1)", async () => {
    const res = await app.request("/api/todos?completed=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(1);
    expect(body.data[0].id).toBe(2);
  });

  it("filters users with wildcard", async () => {
    const res = await app.request("/api/users?name=*Leanne*");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(1);
    expect(body.data[0].name).toBe("Leanne Graham");
  });

  it("serves tRPC ping endpoint via HTTP", async () => {
    const res = await app.request("/api/trpc/ping");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.result.data.json.ok).toBe(true);
    expect(body.result.data.json).toHaveProperty("ts");
  });
});

describe("body size limit", () => {
  it("rejects oversized content-length", async () => {
    const res = await app.request("/api/users", {
      method: "POST",
      headers: { "content-length": String(60 * 1024 * 1024) },
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: "Request body too large" });
  });

  it("rejects oversized streaming body without content-length", async () => {
    const { bodyLimit } = await import("../lib/bodyLimit");
    const miniApp = new Hono();
    miniApp.post("/test", bodyLimit({ maxBytes: 100 }), async c => c.json({ ok: true }, 201));

    const largeBody = new Uint8Array(200);
    const res = await miniApp.request("/test", {
      method: "POST",
      body: largeBody,
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: "Request body too large" });
  });

  it("allows small JSON body within limit", async () => {
    const res = await app.request("/api/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Test",
        username: "testuser",
        email: "test@test.com",
      }),
    });
    expect(res.status).toBe(201);
  });

  it("allows body at exact limit boundary", async () => {
    const { bodyLimit } = await import("../lib/bodyLimit");
    const miniApp = new Hono();
    miniApp.post("/test", bodyLimit({ maxBytes: 100 }), async c => c.json({ ok: true }, 201));

    const okBody = new Uint8Array(100);
    const res = await miniApp.request("/test", {
      method: "POST",
      body: okBody,
    });
    expect(res.status).toBe(201);
  });

  it("rejects non-numeric content-length", async () => {
    const res = await app.request("/api/users", {
      method: "POST",
      headers: { "content-length": "abc" },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: "Request body unreadable",
    });
  });

  it("rejects negative content-length", async () => {
    const res = await app.request("/api/users", {
      method: "POST",
      headers: { "content-length": "-1" },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: "Request body unreadable",
    });
  });

  describe("contextClientIp", () => {
    const trustedPeer = "127.0.0.1";
    const untrustedPeer = "203.0.113.10";
    const firstClient = "198.51.100.20";
    const secondClient = "198.51.100.21";

    function mockContext(remoteAddress: string, xff: string | null) {
      return {
        req: {
          header: (name: string) => (name === "x-forwarded-for" ? xff : null),
          raw: { headers: new Map(xff ? [["x-forwarded-for", xff]] : []) },
        },
        env: { incoming: { socket: { remoteAddress } } },
      } as never;
    }

    it("ignores XFF from an untrusted peer", () => {
      const ip = contextClientIp(mockContext(untrustedPeer, `${firstClient}`));
      expect(ip).toBe(untrustedPeer);
    });

    it("resolves distinct clients behind a trusted proxy", () => {
      const ip1 = contextClientIp(mockContext(trustedPeer, `${firstClient}`));
      const ip2 = contextClientIp(mockContext(trustedPeer, `${secondClient}`));
      expect(ip1).toBe(firstClient);
      expect(ip2).toBe(secondClient);
    });
  });

  it("rejects request with unreadable body stream", async () => {
    const { bodyLimit } = await import("../lib/bodyLimit");
    const miniApp = new Hono();
    miniApp.post("/test", bodyLimit({ maxBytes: 100 }), async c => c.json({ ok: true }, 201));

    const stream = new ReadableStream({
      start(controller) {
        controller.error(new Error("stream error"));
      },
    });

    const res = await miniApp.request("/test", {
      method: "POST",
      body: stream,
      duplex: "half",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: "Request body unreadable",
    });
  });

  it("rejects request when cloned body stream is unavailable", async () => {
    const middleware = bodyLimit({ maxBytes: 100 });
    const c = {
      req: {
        method: "POST",
        header: () => undefined,
        raw: {
          body: new ReadableStream(),
          clone: () => ({ body: null }),
        },
      },
      json: (body: unknown, status: number) => ({ body, status }),
    } as any;
    const res = await middleware(c, vi.fn() as any);
    expect((res as any).status).toBe(400);
    expect((res as any).body).toEqual({ error: "Request body unreadable" });
  });
});

describe("REST API - error handling", () => {
  afterEach(() => {
    vi.mocked(getDb).mockRestore();
  });

  it("returns an error response when getById fails", async () => {
    vi.mocked(getDb).mockImplementation(() => {
      throw new TRPCError({ code: "BAD_REQUEST", message: "db failure" });
    });
    const res = await app.request("/api/users/1");
    expect(res.status).toBe(400);
    const body = (await res.json()) as JsonBody;
    expect(body.message).toBe("db failure");
  });

  it("returns an error response when delete fails", async () => {
    vi.mocked(getDb).mockImplementation(() => {
      throw new TRPCError({ code: "BAD_REQUEST", message: "db failure" });
    });
    const res = await app.request("/api/users/1", { method: "DELETE" });
    expect(res.status).toBe(400);
    const body = (await res.json()) as JsonBody;
    expect(body.message).toBe("db failure");
  });
});

describe("Shared API contract", () => {
  it("bounds collection queries without losing the full count", async () => {
    const db = getDb();
    for (let i = 4; i <= 110; i++) {
      await db.run(sql`INSERT INTO todos(id,user_id,title,completed) VALUES (${i},1,'extra',0)`);
    }
    for (const [query, expected] of [
      ["", 10],
      ["?_limit=1000", 100],
      ["?_start=1", 100],
      ["?_start=1&_end=1000", 100],
    ] as const) {
      const res = await app.request("/api/todos" + query);
      expect(res.status).toBe(200);
      const body = (await res.json()) as JsonBody;
      expect(body.data).toHaveLength(expected);
      expect(body.total).toBe(110);
    }
  });

  it("rejects partial numeric query values and reversed ranges", async () => {
    for (const query of ["?_limit=1.5", "?_page=1x", "?_start=5&_end=2"]) {
      expect((await app.request("/api/posts" + query)).status).toBe(400);
    }
    expect((await app.request("/api/users/1x")).status).toBe(404);
  });

  it("filters booleans according to the database column type", async () => {
    const res = await app.request("/api/todos?completed=true");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.total).toBe(1);
    expect(body.data[0].completed).toBe(true);
  });

  it("supports nested collections and never lets a query override the parent", async () => {
    const res = await app.request("/api/users/1/posts");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.total).toBe(2);
    expect(body.data.every(row => row.userId === 1)).toBe(true);
    expect(await (await app.request("/api/users/1/posts?userId=2")).json()).toEqual({ data: [], total: 0 });
    expect((await app.request("/api/posts/1/photos")).status).toBe(404);
    expect((await app.request("/api/users/9999/posts")).status).toBe(404);
  });

  it("rejects unknown fields and invalid field types", async () => {
    for (const data of [{ unexpected: 1 }, { name: 1 }]) {
      const res = await app.request("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      expect(res.status).toBe(422);
    }
  });

  it("rejects non-object JSON bodies", async () => {
    for (const body of ["null", "[]", "42", '"text"']) {
      expect(
        (await app.request("/api/users", { method: "POST", headers: { "Content-Type": "application/json" }, body }))
          .status
      ).toBe(400);
    }
  });
});

describe("Database mutation contract", () => {
  async function write(method: string, path: string, data: object) {
    return app.request(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  }
  it("maps foreign key and unique conflicts to 409", async () => {
    expect((await write("POST", "/api/posts", { userId: 9999 })).status).toBe(409);
    expect((await write("POST", "/api/users", { username: "Bret" })).status).toBe(409);
    expect((await write("PATCH", "/api/posts/1", { userId: 9999 })).status).toBe(409);
    expect((await write("PATCH", "/api/users/2", { username: "Bret" })).status).toBe(409);
  });
  it("supports sparse create, explicit id, PUT defaults and empty PATCH", async () => {
    const created = await write("POST", "/api/posts", { id: 100, userId: 1, title: "before", body: "old" });
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ id: 100 });
    const put = await write("PUT", "/api/posts/100", { userId: 1, title: "after" });
    expect(put.status).toBe(200);
    expect(await put.json()).toEqual({ id: 100, userId: 1, title: "after", body: null });
    const patch = await write("PATCH", "/api/posts/100", {});
    expect(patch.status).toBe(200);
    expect(await patch.json()).toEqual({ id: 100, userId: 1, title: "after", body: null });
    expect((await write("POST", "/api/posts", {})).status).toBe(201);
  });
  it("cascades through both levels while retaining unrelated rows", async () => {
    expect((await app.request("/api/users/1", { method: "DELETE" })).status).toBe(200);
    for (const path of ["posts/1", "comments/1", "albums/1", "photos/1", "todos/1", "users/1/posts"]) {
      expect((await app.request("/api/" + path)).status).toBe(404);
    }
    expect((await app.request("/api/posts/3")).status).toBe(200);
  });
});

describe("REST boundary cases", () => {
  it.each([0, -7])("allows explicitly created safe integer ID %s to be read, updated and deleted", async id => {
    const write = (method: string, path: string, data: object) =>
      app.request(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    expect((await write("POST", "/api/users", { id, name: "edge" })).status).toBe(201);
    expect((await write("POST", "/api/posts", { userId: id, title: "child" })).status).toBe(201);
    expect((await app.request("/api/users/" + id)).status).toBe(200);
    expect(await (await app.request("/api/users/" + id + "/posts?userId=" + id)).json()).toMatchObject({ total: 1 });
    expect((await write("PATCH", "/api/users/" + id, { name: "updated" })).status).toBe(200);
    expect((await app.request("/api/users/" + id, { method: "DELETE" })).status).toBe(200);
    expect((await app.request("/api/users/" + id)).status).toBe(404);
  });
  it("does not overflow on a very distant page", async () => {
    const res = await app.request("/api/posts?_page=9007199254740991&_limit=100");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: [], total: 3 });
  });
});

describe("REST validation and filtering edge cases", () => {
  it.each(["/api/unknown/1/posts", "/api/users/1/unknown", "/api/users/1x/posts"])(
    "rejects invalid nested path %s",
    async path => {
      expect((await app.request(path)).status).toBe(404);
    }
  );

  it("rejects malformed nested foreign key filters without returning unrelated records", async () => {
    expect(await (await app.request("/api/users/1/posts?userId=1x")).json()).toEqual({ data: [], total: 0 });
  });

  it("handles nested database failures with the REST error contract", async () => {
    vi.mocked(getDb).mockImplementationOnce(() => {
      throw new TRPCError({ code: "BAD_REQUEST", message: "nested lookup failed" });
    });
    const res = await app.request("/api/users/1/posts");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ message: "nested lookup failed" });
  });

  it.each(["PUT", "PATCH"])("rejects invalid fields during %s", async method => {
    const res = await app.request("/api/users/1", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unexpected: "field" }),
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: "Invalid resource fields" });
  });

  it.each(["false", "0"])("filters false boolean aliases (%s)", async completed => {
    const res = await app.request("/api/todos?completed=" + completed);
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.total).toBeGreaterThan(0);
    expect(body.data.every(row => row.completed === false)).toBe(true);
  });

  it.each(["/api/todos?completed=invalid", "/api/posts?userId=", "/api/posts?userId=invalid"])(
    "does not coerce invalid filters (%s)",
    async path => {
      expect(await (await app.request(path)).json()).toEqual({ data: [], total: 0 });
    }
  );

  it("uses an end-only range with a zero offset", async () => {
    const res = await app.request("/api/posts?_end=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as JsonBody;
    expect(body.data).toHaveLength(1);
    expect(body.data[0].id).toBe(1);
    expect(body.total).toBe(3);
  });

  it("resets an omitted completed field during full replacement", async () => {
    const res = await app.request("/api/todos/2", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: 1, title: "replaced" }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: 2, title: "replaced", completed: false });
  });
});

describe("REST mutation failures", () => {
  it("maps a wrapped validation error from a PUT dependency to 422", async () => {
    const invalid = z.string().safeParse(42);
    if (invalid.success) throw new Error("Expected invalid fixture");
    expect(invalid.error).toBeInstanceOf(ZodError);
    vi.mocked(getDb).mockImplementationOnce(() => {
      throw new TRPCError({ code: "BAD_REQUEST", cause: invalid.error });
    });
    const res = await app.request("/api/users/1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "valid" }),
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "Invalid resource fields" });
  });

  it("returns a server error for a non-integrity database write failure", async () => {
    const db = getDb();
    await db.run(sql`ALTER TABLE users RENAME TO unavailable_users`);
    try {
      const res = await app.request("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "blocked" }),
      });
      expect(res.status).toBe(500);
    } finally {
      await db.run(sql`ALTER TABLE unavailable_users RENAME TO users`);
    }
  });
});

describe("application session header over HTTP", () => {
  it("accepts custom session through REST and tRPC with independent gateway authorization", async () => {
    const token = await createSession("admin");
    const headers = { "X-Dashboard-Session": token, Authorization: "Bearer gateway-token" };
    const rest = await app.request("/api/admin/settings/APP_SECRET", { headers });
    expect(rest.status).toBe(200);
    const trpc = await app.request("/api/trpc/admin.auth.verify", { headers });
    expect(trpc.status).toBe(200);
    expect(((await trpc.json()) as JsonBody).result.data.json).toMatchObject({ ok: true, username: "admin" });
  });

  it("rejects invalid custom session for REST mutations and tRPC verify even with a valid Bearer", async () => {
    const token = await createSession("admin");
    const headers = { "X-Dashboard-Session": "forged", Authorization: `Bearer ${token}` };
    const rest = await app.request("/api/admin/data/seed", { method: "POST", headers });
    expect(rest.status).toBe(401);
    const trpc = await app.request("/api/trpc/admin.auth.verify", { headers });
    expect(trpc.status).toBe(200);
    expect(((await trpc.json()) as JsonBody).result.data.json).toEqual({ ok: false });
  });
});

describe("public runtime config", () => {
  it("exposes only the default session header name without caching", async () => {
    const response = await app.request("/api/config");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ adminAuthHeader: "X-Dashboard-Session" });
  });
});
