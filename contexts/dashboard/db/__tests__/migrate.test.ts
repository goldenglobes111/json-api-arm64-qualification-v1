import { createClient } from "@libsql/client";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { applyMigrations } from "../migrate";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { users, posts, comments, albums, photos, todos } from "../schema.js";

let dir: string;
let client: ReturnType<typeof createClient>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "dashboard-integrity-"));
  client = createClient({ url: "file:" + join(dir, "test.db") });
});
afterEach(() => {
  client.close();
  rmSync(dir, { recursive: true, force: true });
});

async function legacy() {
  const source = readFileSync(new URL("../migrations/0000_equal_the_leader.sql", import.meta.url), "utf8");
  for (const stmt of source.split("--> statement-breakpoint")) await client.execute(stmt.trim());
}
async function count(table: string) {
  return Number((await client.execute("SELECT count(*) AS n FROM " + table)).rows[0].n);
}

describe("database integrity migration", () => {
  it("fresh and repeated startup enforce constraints and keep migration history", async () => {
    await applyMigrations(client);
    await applyMigrations(client);
    expect(await count("__drizzle_migrations")).toBe(2);
    expect((await client.execute("PRAGMA foreign_keys")).rows[0].foreign_keys).toBe(1);
    await client.execute("INSERT INTO users(username) VALUES ('alice'),(NULL),(NULL),('Alice')");
    await expect(client.execute("INSERT INTO users(username) VALUES ('alice')")).rejects.toThrow();
    await expect(client.execute("INSERT INTO posts(user_id) VALUES (9999)")).rejects.toThrow();
    await client.execute("INSERT INTO posts(user_id) VALUES (1),(NULL)");
    await client.execute("INSERT INTO comments(post_id) VALUES (1)");
    await client.execute("INSERT INTO albums(user_id) VALUES (1)");
    await client.execute("INSERT INTO photos(album_id) VALUES (1)");
    await client.execute("INSERT INTO todos(user_id) VALUES (1)");
    await client.execute("DELETE FROM users WHERE id=1");
    for (const table of ["comments", "albums", "photos", "todos"]) expect(await count(table)).toBe(0);
    expect(await count("posts")).toBe(1);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
  });

  it("upgrades a legacy database preserving rows, settings, and deleted-ID high water marks", async () => {
    await legacy();
    await client.execute("INSERT INTO users(id, username) VALUES (3,'existing')");
    await client.execute("INSERT INTO posts(id,user_id,title,body) VALUES (8,3,'title','body'),(99,3,'gone','gone')");
    await client.execute("DELETE FROM posts WHERE id=99");
    await client.execute("INSERT INTO comments(id,post_id,name,email,body) VALUES (5,8,'name','email','body')");
    await client.execute("INSERT INTO settings(key,value) VALUES ('custom','unchanged')");
    const before = await Promise.all(
      ["users", "posts", "comments", "settings"].map(table => client.execute("SELECT * FROM " + table))
    );
    await applyMigrations(client);
    await applyMigrations(client);
    const after = await Promise.all(
      ["users", "posts", "comments", "settings"].map(table => client.execute("SELECT * FROM " + table))
    );
    expect(after.map(r => r.rows)).toEqual(before.map(r => r.rows));
    expect(Number((await client.execute("INSERT INTO posts(user_id) VALUES (3) RETURNING id")).rows[0].id)).toBe(100);
    expect(await count("__drizzle_migrations")).toBe(2);
  });

  it.each(["orphan", "duplicate"])("rolls back without changing legacy rows on %s", async defect => {
    await legacy();
    await client.execute("INSERT INTO users(username) VALUES ('alice')");
    if (defect === "orphan") await client.execute("INSERT INTO posts(user_id,title,body) VALUES (999,'a','b')");
    else await client.execute("INSERT INTO users(username) VALUES ('alice')");
    const before = await Promise.all(["users", "posts"].map(table => client.execute("SELECT * FROM " + table)));
    await expect(applyMigrations(client)).rejects.toThrow();
    const after = await Promise.all(["users", "posts"].map(table => client.execute("SELECT * FROM " + table)));
    expect(after.map(r => r.rows)).toEqual(before.map(r => r.rows));
    expect(
      (
        await client.execute(
          "SELECT name FROM sqlite_master WHERE name LIKE '__integrity_%' OR name LIKE '__new_%' OR name='__drizzle_migrations'"
        )
      ).rows
    ).toEqual([]);
    expect((await client.execute("PRAGMA foreign_key_list(posts)")).rows).toEqual([]);
  });
});

describe("migration safety checks", () => {
  it.each([
    "ALTER TABLE posts ADD COLUMN extension TEXT",
    "CREATE INDEX custom_posts_title ON posts(title)",
    "CREATE TRIGGER custom_posts_trigger AFTER INSERT ON posts BEGIN SELECT 1; END",
  ])("preserves an unexpected legacy extension (%s)", async ddl => {
    await legacy();
    await client.execute(ddl);
    const before = await client.execute("SELECT sql FROM sqlite_master ORDER BY name");
    await expect(applyMigrations(client)).rejects.toThrow("Unexpected legacy schema for posts");
    expect((await client.execute("SELECT sql FROM sqlite_master ORDER BY name")).rows).toEqual(before.rows);
  });

  it("does not rebuild legacy tables referenced by another table", async () => {
    await legacy();
    await client.execute("CREATE TABLE extension (id INTEGER PRIMARY KEY, post_id INTEGER REFERENCES posts(id))");
    await expect(applyMigrations(client)).rejects.toThrow("Unexpected foreign keys reference legacy tables");
    expect((await client.execute("PRAGMA foreign_key_list(extension)")).rows).toHaveLength(1);
  });

  it("rejects inconsistent migration ledger entries without changing them", async () => {
    await applyMigrations(client);
    await client.execute("UPDATE __drizzle_migrations SET hash = 'unexpected'");
    const before = await client.execute("SELECT * FROM __drizzle_migrations");
    await expect(applyMigrations(client)).rejects.toThrow("Database migration history does not match the project");
    expect((await client.execute("SELECT * FROM __drizzle_migrations")).rows).toEqual(before.rows);
  });

  it("refuses to migrate with foreign-key enforcement disabled", async () => {
    await client.execute("PRAGMA foreign_keys=OFF");
    await expect(applyMigrations(client)).rejects.toThrow("Database foreign key enforcement is required");
    expect((await client.execute("SELECT name FROM sqlite_master WHERE name='__drizzle_migrations'")).rows).toEqual([]);
  });

  it("detects pre-existing foreign-key violations even with a complete ledger", async () => {
    await applyMigrations(client);
    await client.execute("PRAGMA foreign_keys=OFF");
    await client.execute("INSERT INTO posts (user_id) VALUES (9999)");
    await client.execute("PRAGMA foreign_keys=ON");
    await expect(applyMigrations(client)).rejects.toThrow("Database contains foreign key violations");
    expect(await count("posts")).toBe(1);
    expect(await count("__drizzle_migrations")).toBe(2);
  });

  it("resolves migration files from the deployed bundle layout", async () => {
    cpSync(new URL("../migrations/", import.meta.url), join(dir, "db", "migrations"), { recursive: true });
    vi.doMock("node:url", async importOriginal => {
      const actual = await importOriginal<typeof import("node:url")>();
      return {
        ...actual,
        fileURLToPath(url: string | URL) {
          if (String(url).endsWith("/db/migrate.ts")) return join(dir, "dist", "db", "migrate.js");
          return actual.fileURLToPath(url);
        },
      };
    });
    try {
      vi.resetModules();
      const { applyMigrations: deployedMigrations } = await import("../migrate");
      await deployedMigrations(client);
      expect(await count("__drizzle_migrations")).toBe(2);
      expect((await client.execute("PRAGMA foreign_key_check")).rows).toEqual([]);
    } finally {
      vi.doUnmock("node:url");
      vi.resetModules();
    }
  });

  it("declares each cascade relationship in the Drizzle schema as well as SQL migrations", () => {
    for (const [table, parent, column] of [
      [posts, users, "user_id"],
      [albums, users, "user_id"],
      [todos, users, "user_id"],
      [comments, posts, "post_id"],
      [photos, albums, "album_id"],
    ] as const) {
      const keys = getTableConfig(table).foreignKeys;
      expect(keys).toHaveLength(1);
      expect(keys[0].onDelete).toBe("cascade");
      expect(keys[0].reference().foreignTable).toBe(parent);
      expect(keys[0].reference().columns[0].name).toBe(column);
    }
  });
});

describe("database migration CLI", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.doUnmock("../config.js");
    vi.resetModules();
  });

  it.each(["configured", "default"])("migrates the %s database URL", async mode => {
    const cliUrl = "file:" + join(dir, "cli.db");
    if (mode === "configured") vi.stubEnv("DATABASE_URL", cliUrl);
    else {
      vi.stubEnv("DATABASE_URL", undefined);
      vi.doMock("../config.js", () => ({ DEFAULT_DATABASE_URL: cliUrl }));
    }
    vi.resetModules();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await import("../migrate-cli.js");
    expect(log).toHaveBeenCalledWith("Database migrations complete!");
    const migrated = createClient({ url: cliUrl });
    try {
      expect((await migrated.execute("SELECT count(*) AS n FROM __drizzle_migrations")).rows[0].n).toBe(2);
    } finally {
      migrated.close();
    }
  });
});
