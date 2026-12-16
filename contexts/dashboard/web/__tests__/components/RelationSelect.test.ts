// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import RelationSelect from "@/components/resource/RelationSelect.vue";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/providers/trpc", () => ({ trpcClient: { query } }));

const first = { id: 1, name: "Alice" };
const second = { id: 21, name: "Bob" };

function setup(modelValue: unknown = undefined, resource: "users" | "posts" | "albums" = "users") {
  return mount(RelationSelect, { props: { id: "relation", resource, modelValue }, attachTo: document.body });
}
async function tick() {
  await vi.advanceTimersByTimeAsync(200);
  await flushPromises();
}
beforeEach(() => {
  vi.useFakeTimers();
  query.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("RelationSelect", () => {
  it("loads only when opened, supports pagination and emits numeric IDs", async () => {
    query
      .mockResolvedValueOnce({ data: [first], total: 21 })
      .mockResolvedValueOnce({ data: [second], total: 21 })
      .mockResolvedValueOnce({ data: [first], total: 21 });
    const w = setup();
    expect(query).not.toHaveBeenCalled();
    await w.get("#relation").trigger("click");
    expect(w.text()).toContain("Loading...");
    await tick();
    expect(query).toHaveBeenLastCalledWith(
      "json.users.list",
      expect.objectContaining({ page: 1, limit: 20, filters: {} })
    );
    expect(w.text()).toContain("Page 1 of 2");
    await w
      .findAll("button")
      .find(b => b.text() === "Next")!
      .trigger("click");
    await tick();
    expect(query).toHaveBeenLastCalledWith("json.users.list", expect.objectContaining({ page: 2 }));
    expect(w.text()).toContain("Page 2 of 2");
    await w
      .findAll("button")
      .find(b => b.text() === "Previous")!
      .trigger("click");
    await tick();
    await w
      .findAll("button")
      .find(b => b.text() === "#1 — Alice")!
      .trigger("click");
    expect(w.emitted("update:modelValue")).toEqual([[1]]);
    await w.setProps({ modelValue: 1 });
    expect(w.get("#relation").text()).toContain("#1 — Alice");
    expect(w.find("input").exists()).toBe(false);
    expect(query).toHaveBeenCalledTimes(3);
    w.unmount();
  });

  it("searches title or exact ID, resets pagination and handles empty results", async () => {
    query.mockResolvedValue({ data: [], total: 0 });
    const w = setup(undefined, "posts");
    await w.get("#relation").trigger("click");
    await tick();
    await w.get("input").setValue(" topic ");
    await tick();
    expect(query).toHaveBeenLastCalledWith(
      "json.posts.list",
      expect.objectContaining({ q: "topic", filters: {}, page: 1 })
    );
    expect(w.text()).toContain("No records found.");
    await w.get("input").setValue("#42");
    query.mockResolvedValueOnce({ data: [{ id: 42, title: "Topic" }], total: 1 });
    await tick();
    expect(query).toHaveBeenLastCalledWith(
      "json.posts.list",
      expect.objectContaining({ q: undefined, filters: { id: "42" } })
    );
    expect(w.text()).toContain("#42 — Topic");
    await w.get("input").trigger("keydown", { key: "Escape" });
    expect(w.find("input").exists()).toBe(false);
    w.unmount();
  });

  it("resolves edit selection independently of the current result page", async () => {
    query
      .mockResolvedValueOnce({ id: 300, title: "Existing album" })
      .mockResolvedValueOnce({ data: [{ id: 300, title: "Existing album" }, { id: 2 }], total: 2 });
    const w = setup(300, "albums");
    await flushPromises();
    expect(query).toHaveBeenCalledWith("json.albums.getById", { id: 300 });
    expect(w.get("#relation").text()).toContain("#300 — Existing album");
    await w.get("#relation").trigger("click");
    await tick();
    expect(w.get('[aria-pressed="true"]').text()).toContain("#300");
    expect(w.get('[aria-pressed="false"]').text()).toBe("#2");
    await w.get("#relation").trigger("click");
    expect(w.find("input").exists()).toBe(false);
    w.unmount();
  });

  it("handles missing selected records and query errors without losing the ID", async () => {
    query
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("network"))
      .mockRejectedValueOnce(new Error("network"));
    const w = setup(77);
    await flushPromises();
    expect(w.get("#relation").text()).toContain("#77 — unavailable");
    await w.setProps({ modelValue: 78 });
    await flushPromises();
    expect(w.get("#relation").text()).toContain("#78 — unavailable");
    await w.get("#relation").trigger("click");
    await tick();
    expect(w.get('[role="alert"]').text()).toContain("Unable to load");
    await w.get("#relation").trigger("click");
    query.mockResolvedValueOnce({ data: [first], total: 1 });
    await w.get("#relation").trigger("click");
    await tick();
    expect(w.text()).toContain("#1 — Alice");
    w.unmount();
  });

  it("ignores stale search and selection responses", async () => {
    let finishOld!: (data: unknown) => void;
    query.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishOld = resolve;
        })
    );
    const w = setup();
    await w.get("#relation").trigger("click");
    await tick();
    await w.get("input").setValue("Bob");
    query.mockResolvedValueOnce({ data: [second], total: 1 });
    await tick();
    finishOld({ data: [first], total: 1 });
    await flushPromises();
    expect(w.text()).toContain("#21 — Bob");
    expect(w.text()).not.toContain("#1 — Alice");
    let oldSelection!: (data: unknown) => void;
    query.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          oldSelection = resolve;
        })
    );
    await w.setProps({ modelValue: 1 });
    query.mockResolvedValueOnce(second);
    await w.setProps({ modelValue: 21 });
    await flushPromises();
    oldSelection(first);
    await flushPromises();
    expect(w.get("#relation").text()).toContain("#21 — Bob");
    w.unmount();
  });
  it("ignores stale errors after a new selection or a closed dropdown", async () => {
    let rejectOld!: (error: Error) => void;
    query.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectOld = reject;
        })
    );
    const w = setup(1);
    query.mockResolvedValueOnce(second);
    await w.setProps({ modelValue: 21 });
    await flushPromises();
    rejectOld(new Error("stale selection failure"));
    await flushPromises();
    expect(w.get("#relation").text()).toContain("#21 — Bob");
    expect(w.get("#relation").text()).not.toContain("unavailable");

    let rejectList!: (error: Error) => void;
    query.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectList = reject;
        })
    );
    await w.get("#relation").trigger("click");
    await tick();
    await w.get("#relation").trigger("click");
    rejectList(new Error("stale list failure"));
    await flushPromises();
    query.mockResolvedValueOnce({ data: [second], total: 1 });
    await w.get("#relation").trigger("click");
    await tick();
    expect(w.get('[aria-pressed="true"]').text()).toBe("#21 — Bob");
    expect(w.find('[role="alert"]').exists()).toBe(false);
    w.unmount();
  });
});
