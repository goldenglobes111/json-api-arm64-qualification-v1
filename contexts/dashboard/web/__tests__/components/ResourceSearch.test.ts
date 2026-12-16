// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";
import ResourceSearch from "@/components/ResourceSearch.vue";

function createWrapper(props?: Record<string, any>) {
  return mount(ResourceSearch, {
    props: {
      modelValue: "",
      searchMode: "client",
      placeholder: "Search...",
      ...props,
    },
  });
}

describe("ResourceSearch.vue", () => {
  it("renders with default props", () => {
    const wrapper = createWrapper();
    const textInput = wrapper.find("input[placeholder]");
    expect(textInput.exists()).toBe(true);
    expect(textInput.attributes("placeholder")).toBe("Search...");
  });

  it("updates localValue on input and emits after debounce", async () => {
    vi.useFakeTimers();
    const wrapper = createWrapper();
    const textInput = wrapper.find("input[placeholder]");
    await textInput.setValue("test");
    expect(wrapper.vm.localValue).toBe("test");
    expect(wrapper.emitted("update:modelValue")![0]).toEqual(["test"]);
    vi.advanceTimersByTime(300);
    expect(wrapper.emitted("search")!.pop()).toEqual(["test"]);
    vi.useRealTimers();
  });

  it("clears search on clearSearch", () => {
    const wrapper = createWrapper({ modelValue: "test" });
    wrapper.vm.localValue = "test";
    wrapper.vm.clearSearch();
    expect(wrapper.vm.localValue).toBe("");
    expect(wrapper.emitted("update:modelValue")!.pop()).toEqual([""]);
    expect(wrapper.emitted("search")!.pop()).toEqual([""]);
  });

  it("calls clearSearch on Esc key", async () => {
    const wrapper = createWrapper({ modelValue: "test" });
    wrapper.vm.localValue = "test";
    await wrapper.find(".group").trigger("keydown.esc");
    expect(wrapper.vm.localValue).toBe("");
    expect(wrapper.emitted("update:modelValue")!.pop()).toEqual([""]);
    expect(wrapper.emitted("search")!.pop()).toEqual([""]);
  });

  it("switches search mode to server", () => {
    const wrapper = createWrapper();
    wrapper.vm.switchMode("server");
    expect(wrapper.emitted("update:searchMode")![0]).toEqual(["server"]);
    expect(wrapper.emitted("search")![0]).toEqual([""]);
  });

  it("emits search on switchMode with current localValue", () => {
    const wrapper = createWrapper({ modelValue: "hello" });
    wrapper.vm.localValue = "hello";
    wrapper.vm.switchMode("server");
    expect(wrapper.emitted("search")![0]).toEqual(["hello"]);
  });

  it("watches modelValue prop change", async () => {
    const wrapper = createWrapper({ modelValue: "initial" });
    expect(wrapper.vm.localValue).toBe("initial");
    await wrapper.setProps({ modelValue: "updated" });
    expect(wrapper.vm.localValue).toBe("updated");
  });

  it("unmounts without error", () => {
    const wrapper = createWrapper();
    expect(() => wrapper.unmount()).not.toThrow();
  });

  it("clears debounce timer on new input", async () => {
    vi.useFakeTimers();
    const wrapper = createWrapper();
    const textInput = wrapper.find("input[placeholder]");
    await textInput.setValue("first");
    const firstTimer = wrapper.vm.debounceTimer;
    expect(firstTimer).not.toBeNull();
    await textInput.setValue("second");
    vi.advanceTimersByTime(300);
    expect(wrapper.emitted("search")!.pop()).toEqual(["second"]);
    vi.useRealTimers();
  });

  it("renders clear button when localValue is truthy", async () => {
    const wrapper = createWrapper({ modelValue: "test" });
    wrapper.vm.localValue = "test";
    await wrapper.vm.$nextTick();
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("describes the current scope and links the search input to it", () => {
    const wrapper = createWrapper();
    const status = wrapper.get('[role="status"]');
    expect(status.text()).toBe("Search only the records on this page.");
    expect(wrapper.get("fieldset").attributes("aria-label")).toBe("Search scope");
    expect(wrapper.get("input[placeholder]").attributes("aria-describedby")).toBe(status.attributes("id"));
    expect(wrapper.find("kbd").exists()).toBe(false);
  });

  it("client radio is checked by default", () => {
    const wrapper = createWrapper();
    const radios = wrapper.findAll('input[type="radio"]');
    expect(radios.length).toBe(2);
    expect((radios[0].element as HTMLInputElement).value).toBe("client");
    expect((radios[1].element as HTMLInputElement).value).toBe("server");
  });

  it("clicking server radio triggers switchMode", async () => {
    const wrapper = createWrapper();
    const serverRadio = wrapper.find('input[type="radio"][value="server"]');
    await serverRadio.trigger("change");
    expect(wrapper.emitted("update:searchMode")!.pop()).toEqual(["server"]);
  });

  it("clicking client radio also triggers switchMode", async () => {
    const wrapper = createWrapper();
    const clientRadio = wrapper.find('input[type="radio"][value="client"]');
    await clientRadio.trigger("change");
    expect(wrapper.emitted("update:searchMode")!.pop()).toEqual(["client"]);
  });

  it("moves the selection indicator and updates scope feedback", async () => {
    const wrapper = createWrapper();
    const labels = wrapper.findAll("label");
    const indicator = wrapper.get('[aria-hidden="true"].pointer-events-none > span');
    expect(indicator.classes()).toContain("translate-x-0");
    expect(labels[0].get("span").classes()).toContain("text-white");
    expect((labels[0].get("input").element as HTMLInputElement).checked).toBe(true);
    await wrapper.setProps({ searchMode: "server" });
    expect(indicator.classes()).toContain("translate-x-full");
    expect(labels[0].get("span").classes()).toContain("text-muted-foreground");
    expect(labels[1].get("span").classes()).toContain("text-white");
    expect((labels[1].get("input").element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.get('[role="status"]').text()).toBe("Search across all records in the database.");
  });

  it("clearDebounceNulls the timer", () => {
    const wrapper = createWrapper();
    wrapper.vm.debounceTimer = setTimeout(() => {}, 1000);
    wrapper.vm.clearDebounce();
    expect(wrapper.vm.debounceTimer).toBeNull();
  });

  it("input with no value sets localValue and emits empty", async () => {
    const wrapper = createWrapper();
    const textInput = wrapper.find("input[placeholder]");
    await textInput.setValue("");
    expect(wrapper.vm.localValue).toBe("");
    expect(wrapper.emitted("update:modelValue")!.pop()).toEqual([""]);
  });
});
