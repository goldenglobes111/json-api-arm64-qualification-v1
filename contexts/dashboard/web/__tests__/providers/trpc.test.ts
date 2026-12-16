import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/authToken", () => ({ getAuthToken: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("tRPC application authentication", () => {
  it.each([
    ["X-Dashboard-Session", "session-token"],
    ["X-Auth-Token", "session-token"],
    ["Master-Admin-Token", "session-token"],
    ["Authorization", "session-token"],
    ["X-Dashboard-Session", null],
  ])("discovers %s at runtime when a session exists: %s", async (name, token) => {
    vi.resetModules();
    const { trpcClient } = await import("../../providers/trpc");
    const { getAuthToken } = await import("../../lib/authToken");
    vi.mocked(getAuthToken).mockReturnValue(token);
    const fetchMock = vi.fn(
      async (...[input]: [unknown, RequestInit?]) =>
        new Response(
          JSON.stringify(
            input === "/api/config" ? { adminAuthHeader: name } : [{ result: { data: { json: { ok: true } } } }]
          ),
          {
            headers: { "Content-Type": "application/json" },
          }
        )
    );
    vi.stubGlobal("fetch", fetchMock);
    await trpcClient.query("admin.auth.verify");
    await trpcClient.query("admin.auth.verify");
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/config")).toHaveLength(token ? 1 : 0);
    const calls = fetchMock.mock.calls.filter(([url]) => url !== "/api/config");
    expect(calls).toHaveLength(2);
    for (const [, init] of calls) {
      const headers = new Headers(init?.headers);
      expect(headers.get(name!)).toBe(token && name === "Authorization" ? "Bearer " + token : token);
      if (name !== "Authorization") expect(headers.has("Authorization")).toBe(false);
      expect(init?.credentials).toBe("include");
    }
  });

  it.each([{}, { adminAuthHeader: "Host" }, { adminAuthHeader: 123 }])(
    "fails closed on invalid runtime config",
    async config => {
      vi.resetModules();
      const { trpcClient } = await import("../../providers/trpc");
      const { getAuthToken } = await import("../../lib/authToken");
      vi.mocked(getAuthToken).mockReturnValue("session-token");
      const fetchMock = vi.fn(async () => new Response(JSON.stringify(config)));
      vi.stubGlobal("fetch", fetchMock);
      await expect(trpcClient.query("admin.auth.verify")).rejects.toThrow("Invalid application configuration");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );

  it("retries configuration after a failed discovery without sending credentials", async () => {
    vi.resetModules();
    const { trpcClient } = await import("../../providers/trpc");
    const { getAuthToken } = await import("../../lib/authToken");
    vi.mocked(getAuthToken).mockReturnValue("session-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ adminAuthHeader: "X-Auth-Token" })))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: { data: { json: { ok: true } } } }]), {
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(trpcClient.query("admin.auth.verify")).rejects.toThrow("Cannot load application configuration");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await trpcClient.query("admin.auth.verify");
    expect(new Headers(fetchMock.mock.calls[2][1].headers).get("X-Auth-Token")).toBe("session-token");
  });
});
