import "dotenv/config";
import { createClient } from "@libsql/client";
import { DEFAULT_DATABASE_URL } from "./config.js";
import { applyMigrations } from "./migrate.ts";

const client = createClient({ url: process.env.DATABASE_URL || DEFAULT_DATABASE_URL });
try {
  await applyMigrations(client);
  console.log("Database migrations complete!");
} finally {
  client.close();
}
