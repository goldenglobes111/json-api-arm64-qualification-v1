import { sql } from "drizzle-orm";
import * as schema from "./schema.js";

async function fetchWithRetry(url, retries = 3, timeoutMs = 5000) {
  for (let i = 0; i < retries; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) return res;
    } catch (err) {
      clearTimeout(timer);
      if (i === retries - 1) throw err;
      await new Promise(r => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw new Error(`Failed after ${retries} retries: ${url}`);
}

/** @param {import('./config.js').SeedDb} tx */
async function insertSeedData(tx) {
  const BASE = process.env.SEED_API_BASE_URL || "https://jsonplaceholder.typicode.com";

  const seedUsers = await fetchWithRetry(`${BASE}/users`).then(r => r.json());
  await tx.insert(schema.users).values(
    seedUsers.map(u => ({
      id: u.id,
      name: u.name,
      username: u.username,
      email: u.email,
      address: JSON.stringify(u.address),
      phone: u.phone,
      website: u.website,
      company: JSON.stringify(u.company),
    }))
  );
  console.log(`Inserted ${seedUsers.length} users`);

  const seedPosts = await fetchWithRetry(`${BASE}/posts`).then(r => r.json());
  await tx
    .insert(schema.posts)
    .values(seedPosts.map(p => ({ id: p.id, userId: p.userId, title: p.title, body: p.body })));
  console.log(`Inserted ${seedPosts.length} posts`);

  const seedComments = await fetchWithRetry(`${BASE}/comments`).then(r => r.json());
  await tx
    .insert(schema.comments)
    .values(seedComments.map(c => ({ id: c.id, postId: c.postId, name: c.name, email: c.email, body: c.body })));
  console.log(`Inserted ${seedComments.length} comments`);

  const seedAlbums = await fetchWithRetry(`${BASE}/albums`).then(r => r.json());
  await tx.insert(schema.albums).values(seedAlbums.map(a => ({ id: a.id, userId: a.userId, title: a.title })));
  console.log(`Inserted ${seedAlbums.length} albums`);

  const seedPhotos = await fetchWithRetry(`${BASE}/photos`).then(r => r.json());
  await tx
    .insert(schema.photos)
    .values(
      seedPhotos.map(p => ({ id: p.id, albumId: p.albumId, title: p.title, url: p.url, thumbnailUrl: p.thumbnailUrl }))
    );
  console.log(`Inserted ${seedPhotos.length} photos`);

  const seedTodos = await fetchWithRetry(`${BASE}/todos`).then(r => r.json());
  await tx
    .insert(schema.todos)
    .values(seedTodos.map(t => ({ id: t.id, userId: t.userId, title: t.title, completed: t.completed })));
  console.log(`Inserted ${seedTodos.length} todos`);

  console.log("Seeding complete!");
}

/** @param {import('./config.js').SeedDb} tx
 *  @param {boolean} [resetSequence]
 */
export async function replaceSeedData(tx, resetSequence) {
  await tx.delete(schema.photos).run();
  await tx.delete(schema.comments).run();
  await tx.delete(schema.posts).run();
  await tx.delete(schema.albums).run();
  await tx.delete(schema.todos).run();
  await tx.delete(schema.users).run();

  if (resetSequence) {
    try {
      await tx.run(
        sql`DELETE FROM sqlite_sequence WHERE name IN ('users', 'posts', 'comments', 'albums', 'photos', 'todos')`
      );
    } catch {
      // sqlite_sequence may not exist
    }
  }

  await insertSeedData(tx);
}

/** @param {import('./config.js').SeedDb} dbInstance */
export async function seedDatabase(dbInstance) {
  await dbInstance.transaction(async tx => {
    for (const table of [schema.users, schema.posts, schema.comments, schema.albums, schema.photos, schema.todos]) {
      const existing = await tx.select({ id: table.id }).from(table).limit(1);
      if (existing.length > 0) {
        console.log("Database contains resource data, skipping seed.");
        return;
      }
    }
    await insertSeedData(tx);
  });
}
