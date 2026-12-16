import { z } from "zod";
import { createRouter, publicQuery } from "../middleware";
import { users, posts, comments, albums, photos, todos } from "@db/schema";
import type { User } from "@db/schema";
import {
  listInputSchema,
  handleList,
  handleCount,
  handleGetById,
  handleCreate,
  handleUpdate,
  handleDelete,
} from "./handlers";
import { getFeatureCards } from "./featureCards";

export const VALID_RESOURCES = ["users", "posts", "comments", "albums", "photos", "todos"] as const;

type ResourceTable = typeof users | typeof posts | typeof comments | typeof albums | typeof photos | typeof todos;

interface ResourceConfig<TTable extends ResourceTable> {
  name: string;
  table: TTable;
  searchFields: string[];
  createSchema: z.ZodObject<z.ZodRawShape>;
  updateSchema: z.ZodObject<z.ZodRawShape>;
}

function createCrudRoutes<TTable extends ResourceTable>(config: ResourceConfig<TTable>) {
  const { name, table, searchFields, createSchema, updateSchema } = config;
  type Row = TTable["$inferSelect"];
  return createRouter({
    list: publicQuery.input(listInputSchema).query(({ input }) => handleList<Row>(name, table, input, searchFields)),

    count: publicQuery.query(() => handleCount(name, table)),

    getById: publicQuery
      .input(z.object({ id: z.number().int() }))
      .query(({ input }) => handleGetById<Row>(name, table, input.id)),

    create: publicQuery
      .input(createSchema)
      .mutation(({ input }) => handleCreate<Row>(name, table, input as Record<string, unknown>)),

    update: publicQuery
      .input(z.object({ id: z.number().int(), data: updateSchema }))
      .mutation(({ input }) => handleUpdate<Row>(name, table, input.id, input.data as Record<string, unknown>)),

    delete: publicQuery
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => handleDelete(name, table, input.id)),
  });
}

function serializeUser(input: Record<string, unknown>): Record<string, unknown> {
  const data = { ...input };
  if (data.address && typeof data.address === "object") data.address = JSON.stringify(data.address);
  if (data.company && typeof data.company === "object") data.company = JSON.stringify(data.company);
  return data;
}

function tryParseJson(value: string): string | object {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? (parsed as object) : value;
  } catch {
    return value;
  }
}

type DeserializedUser = Omit<User, "address" | "company"> & {
  address: string | object | null;
  company: string | object | null;
};

function deserializeUser(user: User): DeserializedUser {
  return {
    ...user,
    address: typeof user.address === "string" ? tryParseJson(user.address) : user.address,
    company: typeof user.company === "string" ? tryParseJson(user.company) : user.company,
  };
}

// The REST contract accepts sparse records. UI procedures retain stricter form validation.
const textField = z.string().nullable().optional();
const foreignKey = z.number().int().nullable().optional();
const jsonField = z
  .union([z.string(), z.record(z.string(), z.unknown())])
  .nullable()
  .optional();
const restFields = {
  users: {
    name: textField,
    username: textField,
    email: textField,
    phone: textField,
    website: textField,
    address: jsonField,
    company: jsonField,
  },
  posts: { userId: foreignKey, title: textField, body: textField },
  comments: { postId: foreignKey, name: textField, email: textField, body: textField },
  albums: { userId: foreignKey, title: textField },
  photos: { albumId: foreignKey, title: textField, url: textField, thumbnailUrl: textField },
  todos: { userId: foreignKey, title: textField, completed: z.boolean().optional() },
};
const resourceTables = { users, posts, comments, albums, photos, todos };
type Resource = keyof typeof resourceTables;

export async function writeRestResource(resource: Resource, body: unknown, id?: number, replace = false) {
  const fields = restFields[resource];
  const parsed = z.strictObject({ ...fields, id: z.number().int().nullable().optional() }).parse(body);
  const data: Record<string, unknown> = { ...parsed };
  if (id !== undefined || data.id == null) delete data.id;
  if (replace) {
    for (const key of Object.keys(fields)) {
      if (!(key in data)) data[key] = key === "completed" ? false : null;
    }
  }
  const values = resource === "users" ? serializeUser(data) : data;
  const table = resourceTables[resource];
  const result =
    id === undefined ? await handleCreate(resource, table, values) : await handleUpdate(resource, table, id, values);
  return resource === "users" && result ? deserializeUser(result as User) : result;
}

export type ResourceCounts = Record<(typeof VALID_RESOURCES)[number], number>;

export const jsonServerRouter = createRouter({
  getCounts: publicQuery.query(async () => {
    const [userCount, postCount, commentCount, albumCount, photoCount, todoCount] = await Promise.all([
      handleCount("users", users),
      handleCount("posts", posts),
      handleCount("comments", comments),
      handleCount("albums", albums),
      handleCount("photos", photos),
      handleCount("todos", todos),
    ]);
    return {
      users: userCount,
      posts: postCount,
      comments: commentCount,
      albums: albumCount,
      photos: photoCount,
      todos: todoCount,
    } satisfies ResourceCounts;
  }),

  getFeatureCards: publicQuery.query(() => getFeatureCards()),

  // ===== USERS =====
  users: createRouter({
    list: publicQuery.input(listInputSchema).query(async ({ input }) => {
      const result = await handleList<User>("users", users, input, [
        "name",
        "username",
        "email",
        "phone",
        "website",
        "address",
        "company",
      ]);
      return { ...result, data: result.data.map(deserializeUser) };
    }),

    count: publicQuery.query(() => handleCount("users", users)),

    getById: publicQuery.input(z.object({ id: z.number().int() })).query(async ({ input }) => {
      const item = await handleGetById<User>("users", users, input.id);
      return item ? deserializeUser(item) : null;
    }),

    create: publicQuery
      .input(
        z.strictObject({
          name: z.string().nullable().optional(),
          username: z.string().nullable().optional(),
          email: z.string().nullable().optional(),
          address: z
            .union([z.string(), z.record(z.string(), z.unknown())])
            .nullable()
            .optional(),
          phone: z.string().nullable().optional(),
          website: z.string().nullable().optional(),
          company: z
            .union([z.string(), z.record(z.string(), z.unknown())])
            .nullable()
            .optional(),
        })
      )
      .mutation(async ({ input }) => {
        const result = await handleCreate<User>("users", users, serializeUser(input));
        return deserializeUser(result);
      }),

    update: publicQuery
      .input(
        z.object({
          id: z.number().int(),
          data: z.strictObject({
            name: z.string().nullable().optional(),
            username: z.string().nullable().optional(),
            email: z.string().nullable().optional(),
            address: z
              .union([z.string(), z.record(z.string(), z.unknown())])
              .nullable()
              .optional(),
            phone: z.string().nullable().optional(),
            website: z.string().nullable().optional(),
            company: z
              .union([z.string(), z.record(z.string(), z.unknown())])
              .nullable()
              .optional(),
          }),
        })
      )
      .mutation(async ({ input }) => {
        const result = await handleUpdate<User>("users", users, input.id, serializeUser(input.data));
        return result ? deserializeUser(result) : null;
      }),

    delete: publicQuery
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input }) => handleDelete("users", users, input.id)),
  }),

  // ===== POSTS =====
  posts: createCrudRoutes({
    name: "posts",
    table: posts,
    searchFields: ["title", "body"],
    createSchema: z.strictObject({
      userId: z.number().int().positive(),
      title: z.string().min(1),
      body: z.string().min(1),
    }),
    updateSchema: z.strictObject({
      userId: z.number().int().positive().optional(),
      title: z.string().min(1).optional(),
      body: z.string().min(1).optional(),
    }),
  }),

  // ===== COMMENTS =====
  comments: createCrudRoutes({
    name: "comments",
    table: comments,
    searchFields: ["name", "email", "body"],
    createSchema: z.strictObject({
      postId: z.number().int().positive(),
      name: z.string().min(1),
      email: z.string().email(),
      body: z.string().min(1),
    }),
    updateSchema: z.strictObject({
      postId: z.number().int().positive().optional(),
      name: z.string().min(1).optional(),
      email: z.string().email().optional(),
      body: z.string().min(1).optional(),
    }),
  }),

  // ===== ALBUMS =====
  albums: createCrudRoutes({
    name: "albums",
    table: albums,
    searchFields: ["title"],
    createSchema: z.strictObject({
      userId: z.number().int().positive(),
      title: z.string().min(1),
    }),
    updateSchema: z.strictObject({
      userId: z.number().int().positive().optional(),
      title: z.string().min(1).optional(),
    }),
  }),

  // ===== PHOTOS =====
  photos: createCrudRoutes({
    name: "photos",
    table: photos,
    searchFields: ["title", "url", "thumbnailUrl"],
    createSchema: z.strictObject({
      albumId: z.number().int().positive(),
      title: z.string().min(1),
      url: z.string().url(),
      thumbnailUrl: z.string().url(),
    }),
    updateSchema: z.strictObject({
      albumId: z.number().int().positive().optional(),
      title: z.string().min(1).optional(),
      url: z.string().url().optional(),
      thumbnailUrl: z.string().url().optional(),
    }),
  }),

  // ===== TODOS =====
  todos: createCrudRoutes({
    name: "todos",
    table: todos,
    searchFields: ["title"],
    createSchema: z.strictObject({
      userId: z.number().int().positive(),
      title: z.string().min(1),
      completed: z.boolean().default(false),
    }),
    updateSchema: z.strictObject({
      userId: z.number().int().positive().optional(),
      title: z.string().min(1).optional(),
      completed: z.boolean().optional(),
    }),
  }),
});
