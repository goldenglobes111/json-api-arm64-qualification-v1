import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Client } from "@libsql/client";
import { readMigrationFiles } from "drizzle-orm/migrator";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsFolder = existsSync(join(here, "migrations"))
  ? join(here, "migrations")
  : join(here, "..", "..", "db", "migrations");

// Do not silently discard extensions or pre-existing constraints on rebuilt tables.
const legacyColumns = {
  albums: ["id", "user_id", "title"],
  posts: ["id", "user_id", "title", "body"],
  comments: ["id", "post_id", "name", "email", "body"],
  photos: ["id", "album_id", "title", "url", "thumbnail_url"],
  todos: ["id", "user_id", "title", "completed"],
};

async function checkLegacySchema(tx: Awaited<ReturnType<Client["transaction"]>>) {
  for (const [table, columns] of Object.entries(legacyColumns)) {
    const actual = await tx.execute(`PRAGMA table_info(${table})`);
    const foreignKeys = await tx.execute(`PRAGMA foreign_key_list(${table})`);
    const extensions = await tx.execute({
      sql: "SELECT name FROM sqlite_master WHERE tbl_name = ? AND type IN ('index', 'trigger')",
      args: [table],
    });
    if (
      JSON.stringify(actual.rows.map(row => row.name)) !== JSON.stringify(columns) ||
      foreignKeys.rows.length ||
      extensions.rows.length
    ) {
      throw new Error(`Unexpected legacy schema for ${table}; review migration before proceeding`);
    }
  }
  const incoming = await tx.execute(
    "SELECT count(*) AS n FROM sqlite_master AS m, pragma_foreign_key_list(m.name) AS fk WHERE m.type='table' AND fk.[table] IN ('albums','posts','comments','photos','todos')"
  );
  if (Number(incoming.rows[0]?.n) !== 0) {
    throw new Error("Unexpected foreign keys reference legacy tables; review migration before proceeding");
  }
}

export async function applyMigrations(client: Client): Promise<void> {
  const migrations = readMigrationFiles({ migrationsFolder });
  const tx = await client.transaction("write");
  try {
    const foreignKeyStatus = await tx.execute("PRAGMA foreign_keys");
    if (Number(foreignKeyStatus.rows[0]?.foreign_keys) !== 1) {
      throw new Error("Database foreign key enforcement is required");
    }
    await tx.execute(
      "CREATE TABLE IF NOT EXISTS __drizzle_migrations (id SERIAL PRIMARY KEY, hash TEXT NOT NULL, created_at NUMERIC)"
    );
    const applied = await tx.execute("SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at");
    if (
      applied.rows.some(
        (row, i) => row.hash !== migrations[i]?.hash || Number(row.created_at) !== migrations[i]?.folderMillis
      )
    ) {
      throw new Error("Database migration history does not match the project");
    }
    for (const migration of migrations.slice(applied.rows.length)) {
      if (migration === migrations[1]) await checkLegacySchema(tx);
      for (const statement of migration.sql.map(s => s.trim()).filter(Boolean)) {
        // The original Docker entrypoint created the initial schema without a ledger.
        // Reconcile missing baseline tables without replacing existing data.
        const sql =
          migration === migrations[0]
            ? statement.replace(/^CREATE (TABLE|UNIQUE INDEX) /i, "CREATE $1 IF NOT EXISTS ")
            : statement;
        await tx.execute(sql);
      }
      await tx.execute({
        sql: "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
        args: [migration.hash, migration.folderMillis],
      });
    }
    const violations = await tx.execute("PRAGMA foreign_key_check");
    if (violations.rows.length) throw new Error("Database contains foreign key violations");
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }
}
