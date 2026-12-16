import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { applyMigrations } from "../migrate";
import { seedDatabase } from "../seed-data";
import * as schema from "../schema";

describe("startup seed safety", () => {
  it("does not seed over existing nullable resources even with no users", async () => {
    const dir = mkdtempSync(join(tmpdir(), "seed-integrity-"));
    const client = createClient({ url: "file:" + join(dir, "test.db") });
    const fetch = vi.spyOn(globalThis, "fetch");
    try {
      await applyMigrations(client);
      await client.execute("INSERT INTO posts(title) VALUES ('existing')");
      await seedDatabase(drizzle(client, { schema }));
      expect(fetch).not.toHaveBeenCalled();
      expect((await client.execute("SELECT title FROM posts")).rows[0].title).toBe("existing");
    } finally {
      fetch.mockRestore();
      client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
