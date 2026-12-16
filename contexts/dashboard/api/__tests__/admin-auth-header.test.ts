import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("admin authentication header configuration", () => {
  it.each(["X-Auth-Token", "Master-Admin-Token"])("uses only the configured header: %s", async name => {
    vi.stubEnv("HEADER_ADMIN_AUTHENTICATION", name);
    vi.resetModules();
    const { adminAuthHeader } = await import("../lib/adminAuthHeader");
    const { getSessionToken } = await import("../lib/adminAuth");
    expect(adminAuthHeader).toBe(name);
    expect(getSessionToken(new Headers({ [name.toLowerCase()]: "a.b", Authorization: "Bearer gateway" }))).toBe("a.b");
    expect(getSessionToken(new Headers({ Authorization: "Bearer a.b" }))).toBeNull();
    expect(getSessionToken(new Headers({ "X-Dashboard-Session": "a.b" }))).toBeNull();
    expect(getSessionToken(new Headers({ [name]: "wrong", Authorization: "Bearer a.b" }))).toBe("");
    expect(getSessionToken(new Headers({ [name]: "", Authorization: "Bearer a.b" }))).toBe("");
  });

  it("uses Bearer only when Authorization is selected", async () => {
    vi.stubEnv("HEADER_ADMIN_AUTHENTICATION", "aUtHoRiZaTiOn");
    vi.resetModules();
    const { getSessionToken } = await import("../lib/adminAuth");
    expect(getSessionToken(new Headers({ Authorization: "Bearer a.b" }))).toBe("a.b");
    expect(getSessionToken(new Headers({ Authorization: "a.b" }))).toBeNull();
    expect(getSessionToken(new Headers({ "X-Dashboard-Session": "a.b" }))).toBeNull();
  });

  it.each(["Bad Header", "X-Token\n", "Host", "Cookie", "Content-Type", "Sec-Token", "X-Forwarded-For"])(
    "rejects %j at startup",
    async name => {
      vi.stubEnv("HEADER_ADMIN_AUTHENTICATION", name);
      vi.resetModules();
      await expect(import("../lib/adminAuthHeader")).rejects.toThrow("Invalid HEADER_ADMIN_AUTHENTICATION");
    }
  );
});
