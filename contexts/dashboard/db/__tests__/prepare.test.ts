import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  applyMigrations: vi.fn(),
  close: vi.fn(),
  seedDatabase: vi.fn(),
  seedSettings: vi.fn(),
  seedAdmin: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("@libsql/client", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../migrate", () => ({ applyMigrations: mocks.applyMigrations }));

vi.mock("drizzle-orm/libsql", () => ({
  drizzle: vi.fn(() => ({ kind: "db" })),
}));

vi.mock("../seed.js", () => ({
  seedDatabase: mocks.seedDatabase,
}));
vi.mock("../seed-settings.js", () => ({
  seedSettings: mocks.seedSettings,
}));
vi.mock("../seed-admin.js", () => ({
  seedAdmin: mocks.seedAdmin,
}));

import { DEFAULT_DATABASE_URL } from "../config";

describe("prepareDatabase", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SEED_DATA_ON_STARTUP", "false");
    mocks.applyMigrations.mockResolvedValue(undefined);
    mocks.seedDatabase.mockResolvedValue(undefined);
    mocks.seedSettings.mockResolvedValue(undefined);
    mocks.seedAdmin.mockResolvedValue(undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("closes the client after successful preparation", async () => {
    const { prepareDatabase } = await import("../prepare");
    await prepareDatabase({
      close: mocks.close,
    } as never);
    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(mocks.seedDatabase).not.toHaveBeenCalled();
    expect(mocks.seedSettings).toHaveBeenCalledTimes(1);
    expect(mocks.seedAdmin).toHaveBeenCalledTimes(1);
    expect(mocks.applyMigrations).toHaveBeenCalledTimes(1);
  });

  it("loads remote demo data only when explicitly enabled", async () => {
    vi.stubEnv("SEED_DATA_ON_STARTUP", "true");
    const { prepareDatabase } = await import("../prepare");
    await prepareDatabase({ close: mocks.close } as never);
    expect(mocks.seedDatabase).toHaveBeenCalledTimes(1);
  });

  it("closes the client when migration execution fails", async () => {
    mocks.applyMigrations.mockRejectedValueOnce(new Error("migration failed"));
    const { prepareDatabase } = await import("../prepare");

    await expect(
      prepareDatabase({
        close: mocks.close,
      } as never)
    ).rejects.toThrow("migration failed");

    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(mocks.seedDatabase).not.toHaveBeenCalled();
    expect(mocks.seedSettings).not.toHaveBeenCalled();
    expect(mocks.seedAdmin).not.toHaveBeenCalled();
  });

  it("closes the client when a seed fails", async () => {
    mocks.seedSettings.mockRejectedValueOnce(new Error("seed failed"));
    const { prepareDatabase } = await import("../prepare");
    await expect(
      prepareDatabase({
        close: mocks.close,
      } as never)
    ).rejects.toThrow("seed failed");
    expect(mocks.close).toHaveBeenCalledTimes(1);
    expect(mocks.applyMigrations).toHaveBeenCalledTimes(1);
  });

  it("main() creates client and calls prepareDatabase", async () => {
    const mockClient = { close: mocks.close };
    mocks.createClient.mockReturnValue(mockClient);
    process.env.DATABASE_URL = "file:test.db";
    const { main } = await import("../prepare");
    await main();
    expect(mocks.createClient).toHaveBeenCalledWith({ url: "file:test.db" });
    expect(mocks.close).toHaveBeenCalledTimes(1);
    delete process.env.DATABASE_URL;
  });

  it("main() uses default URL when DATABASE_URL is not set", async () => {
    const mockClient = { close: mocks.close };
    mocks.createClient.mockReturnValue(mockClient);
    delete process.env.DATABASE_URL;
    const { main } = await import("../prepare");
    await main();
    expect(mocks.createClient).toHaveBeenCalledWith({ url: DEFAULT_DATABASE_URL });
    expect(mocks.close).toHaveBeenCalledTimes(1);
  });
});
