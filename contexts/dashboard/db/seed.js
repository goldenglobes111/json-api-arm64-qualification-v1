import "dotenv/config";
import { fileURLToPath } from "node:url";
import { getDb } from "./config.js";
import { seedDatabase } from "./seed-data.js";

export { replaceSeedData, seedDatabase } from "./seed-data.js";

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainModule) {
  seedDatabase(getDb()).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
