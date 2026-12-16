import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const state = vi.hoisted(() => ({
  commands: [],
  closed: false,
  defaultUrl: "",
  closeError: false,
  questionError: false,
  client: null,
}));
vi.mock("../../db/config.js", () => ({
  get DEFAULT_DATABASE_URL() {
    return state.defaultUrl;
  },
}));
vi.mock("node:readline", () => ({
  createInterface: () => ({
    question: (_prompt, answer) => {
      if (state.questionError) throw new Error("Input unavailable");
      const line = state.commands.shift();
      if (line === undefined) throw new Error("Unexpected inspector prompt");
      queueMicrotask(() => answer(line));
    },
    close: () => {},
  }),
}));
vi.mock("@libsql/client", async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    createClient: options => {
      const client = actual.createClient(options);
      const close = client.close.bind(client);
      client.close = () => {
        close();
        state.closed = true;
        if (state.closeError) throw new Error("Close failed");
      };
      state.client = client;
      return client;
    },
  };
});

let directory;
let url;
let originalArgv;
let output;
let errors;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), "inspect-db-test-"));
  url = "file:" + join(directory, "test.db");
  originalArgv = process.argv;
  const fixture = createClient({ url });
  try {
    const schema = readFileSync(new URL("../../db/migrations/0000_equal_the_leader.sql", import.meta.url), "utf8");
    for (const stmt of schema.split("--> statement-breakpoint")) await fixture.execute(stmt.trim());
    await fixture.execute("INSERT INTO users (id, name, username) VALUES (1,'Alice','alice'),(2,'Bob','bob')");
    await fixture.execute({
      sql: "INSERT INTO albums (id,user_id,title) VALUES (1,1,?)",
      args: ["long-title-" + "x".repeat(70)],
    });
    await fixture.execute(
      "INSERT INTO settings (key,value,type,\"group\",is_public) VALUES ('PRIVATE_FIXTURE','fixture-private','string','demo',0),('PUBLIC_FIXTURE','fixture-public','string','demo',1),('EMPTY_FIXTURE','','string',NULL,1)"
    );
  } finally {
    fixture.close();
  }
  state.closed = false;
  state.defaultUrl = url;
  state.closeError = false;
  state.questionError = false;
  state.client = null;
  state.commands = [];
  output = [];
  errors = [];
  vi.spyOn(console, "log").mockImplementation((...args) => {
    output.push(args.join(" "));
  });
  vi.spyOn(console, "error").mockImplementation((...args) => {
    errors.push(args.join(" "));
  });
  vi.stubEnv("DATABASE_URL", url);
  vi.resetModules();
});

afterEach(() => {
  process.argv = originalArgv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true, force: true });
});

async function runInspector(args, commands = []) {
  process.argv = [process.execPath, "scripts/inspect-db.js", ...args];
  state.commands = commands;
  const module = await import("../inspect-db.js");
  await vi.waitFor(() => expect(state.closed).toBe(true));
  expect(state.commands).toEqual([]);
  return module;
}

describe("formatSettingValue", () => {
  it("masks private values unless reveal is requested and handles empty values", async () => {
    const { formatSettingValue } = await runInspector(["--help"]);
    expect(formatSettingValue({ value: "fixture-private", isPublic: false }, false)).toBe("********");
    expect(formatSettingValue({ value: "fixture-private", isPublic: false }, true)).toBe("fixture-private");
    expect(formatSettingValue({ value: "fixture-public", isPublic: true }, false)).toBe("fixture-public");
    expect(formatSettingValue({ value: "", isPublic: true }, false)).toBe("(empty)");
    expect(formatSettingValue({ value: "", isPublic: false }, true)).toBe("(empty)");
  });
});

describe("database inspector CLI", () => {
  it("lists, filters, searches and describes records in a disposable database", async () => {
    await runInspector(
      [],
      [
        "",
        "TABLES",
        "schema users",
        "select users",
        "select albums 1",
        "select comments",
        "where users id >= 2",
        "find users username alice",
        "search users Alice",
        "search albums long-title",
        "count users",
        "relationships",
        "help",
        "exit",
      ]
    );
    const log = output.join("\n");
    expect(log).toContain("Alice");
    expect(log).toContain("Bob");
    expect(log).toContain("(empty)");
    expect(log).toContain("...");
    expect(log).toContain("(1 row)");
    expect(log).toContain("(2 rows)");
    expect(log).toContain("users: 2 rows");
    expect(log).toContain("users.id = posts.userId");
    expect(log).toContain("Commands:");
    expect(errors).toEqual([]);
  });

  it("validates command inputs and never reveals private settings by default", async () => {
    await runInspector(
      [],
      [
        "schema",
        "select missing",
        "where missing id = 1",
        "where users missing = 1",
        "where users id invalid 1",
        "where users id",
        "search missing text",
        "count missing",
        "settings",
        "settings demo",
        "settings missing",
        "setting",
        "setting missing",
        "setting PRIVATE_FIXTURE",
        "setting PUBLIC_FIXTURE",
        "setting EMPTY_FIXTURE",
        "unsupported",
        "q",
      ]
    );
    const log = output.join("\n");
    expect(log).toContain("Unknown table:");
    expect(log).toContain("Unknown column:");
    expect(log).toContain("Invalid operator:");
    expect(log).toContain("No settings in group 'missing'");
    expect(log).toContain("Usage: setting <key>");
    expect(log).toContain("Setting 'missing' not found");
    expect(log).toContain("fixture-public");
    expect(log).toContain("********");
    expect(log).not.toContain("fixture-private");
    expect(log).toContain("(ungrouped)");
    expect(log).toContain("Unknown command: unsupported");
    expect(errors).toEqual([]);
  });

  it("rejects inherited object properties as table names and operators", async () => {
    await runInspector(
      [],
      [
        "schema constructor",
        "select __proto__",
        "where toString id = 1",
        "search constructor Alice",
        "count toString",
        "where users id constructor 1",
        "count",
        "exit",
      ]
    );
    const log = output.join("\n");
    for (const name of ["constructor", "__proto__", "toString"]) {
      expect(log).toContain("Unknown table: " + name);
    }
    expect(log).toContain("Invalid operator: constructor");
    expect(log).toContain("Unknown table: undefined");
    expect(errors).toEqual([]);
  });

  it("returns no results for unmatched text and counts an empty table as zero", async () => {
    await runInspector([], ["search users nonexistent-fixture", "count comments", "exit"]);
    const log = output.join("\n");
    expect(log).toContain("(empty)");
    expect(log).toContain("comments: 0 rows");
    expect(log).not.toContain("Alice");
    expect(log).not.toContain("Bob");
    expect(errors).toEqual([]);
  });

  it("prints help when reveal is requested without a command", async () => {
    await runInspector(["--reveal"]);
    expect(output.join("\n")).toContain("Commands:");
    expect(errors.join("\n")).toContain("Warning: Revealing private settings");
  });

  it("reports an empty settings table", async () => {
    const fixture = createClient({ url });
    await fixture.execute("DELETE FROM settings");
    fixture.close();
    state.closed = false;
    await runInspector(["--settings"]);
    expect(output.join("\n")).toContain("No settings found.");
  });

  it("uses the default database URL and masks private settings", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    await runInspector(["--settings", "demo"]);
    expect(output.join("\n")).toContain("fixture-public");
    expect(output.join("\n")).not.toContain("fixture-private");
  });

  it("reports a database query error and closes the client", async () => {
    const fixture = createClient({ url });
    await fixture.execute("DROP TABLE comments");
    fixture.close();
    state.closed = false;
    await runInspector(["--count", "comments"]);
    expect(errors.join("\n")).toContain("no such table");
  });

  it("prints a singular settings count for one matching row", async () => {
    const fixture = createClient({ url });
    await fixture.execute("UPDATE settings SET \"group\"='single' WHERE key='PUBLIC_FIXTURE'");
    fixture.close();
    state.closed = false;
    await runInspector(["--settings", "single"]);
    expect(output.join("\n")).toContain("(1 setting)");
  });

  it("reports a fatal batch shutdown error with a nonzero exit status", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {});
    state.closeError = true;
    try {
      await runInspector(["--help"]);
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
      expect(errors.join("\n")).toContain("Close failed");
    } finally {
      state.closeError = false;
    }
  });

  it("reports a fatal interactive input error with a nonzero exit status", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {});
    state.questionError = true;
    process.argv = [process.execPath, "scripts/inspect-db.js"];
    try {
      await import("../inspect-db.js");
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
      expect(errors.join("\n")).toContain("Input unavailable");
    } finally {
      state.questionError = false;
      if (!state.closed) state.client.close();
    }
  });

  it("reveals only synthetic settings when explicitly requested in batch mode", async () => {
    await runInspector(["--setting", "PRIVATE_FIXTURE", "--reveal"]);
    expect(output.join("\n")).toContain("fixture-private");
    expect(errors.join("\n")).toContain("Warning: Revealing private settings");
  });
});
