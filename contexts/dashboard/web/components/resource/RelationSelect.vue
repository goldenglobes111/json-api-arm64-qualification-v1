<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { ChevronDown, Check } from "@lucide/vue";
import { trpcClient } from "@/providers/trpc";
import type { RelationResource } from "@/lib/resourceFields";

interface RelationItem {
  id: number;
  name?: string | null;
  title?: string | null;
}

const props = defineProps<{
  id: string;
  resource: RelationResource;
  modelValue: unknown;
}>();
const emit = defineEmits<{ "update:modelValue": [id: number] }>();

const open = ref(false);
const search = ref("");
const page = ref(1);
const limit = 20;
const items = ref<RelationItem[]>([]);
const total = ref(0);
const loading = ref(false);
const failed = ref(false);
const selected = ref<RelationItem | null>(null);
const selectedUnavailable = ref(false);
const trigger = ref<HTMLButtonElement>();
const searchInput = ref<HTMLInputElement>();

function itemLabel(item: RelationItem) {
  const name = props.resource === "users" ? item.name : item.title;
  return name ? "#" + item.id + " — " + name : "#" + item.id;
}

const selectedLabel = computed(() => {
  if (selected.value) return itemLabel(selected.value);
  if (typeof props.modelValue !== "number") return "Select a record...";
  return "#" + props.modelValue + (selectedUnavailable.value ? " — unavailable" : "");
});

watch(
  () => [props.resource, props.modelValue] as const,
  async ([resource, id], _, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    selectedUnavailable.value = false;
    if (selected.value?.id === id && selected.value) return;
    selected.value = null;
    if (typeof id !== "number") return;
    try {
      const result = (await trpcClient.query("json." + resource + ".getById", { id })) as RelationItem | null;
      if (active) {
        selected.value = result;
        selectedUnavailable.value = !result;
      }
    } catch {
      if (active) selectedUnavailable.value = true;
    }
  },
  { immediate: true }
);

watch([open, search, page], ([visible, query, current], _, onCleanup) => {
  if (!visible) return;
  let active = true;
  loading.value = true;
  failed.value = false;
  items.value = [];
  total.value = 0;
  const timer = setTimeout(async () => {
    const term = query.trim();
    const numeric = /^#?\d+$/.test(term);
    try {
      const result = (await trpcClient.query("json." + props.resource + ".list", {
        filters: numeric ? { id: term.replace(/^#/, "") } : {},
        q: term && !numeric ? term : undefined,
        sort: "id",
        order: "asc",
        page: current,
        limit,
      })) as { data: RelationItem[]; total: number };
      if (active) {
        items.value = result.data;
        total.value = result.total;
      }
    } catch {
      if (active) failed.value = true;
    } finally {
      if (active) loading.value = false;
    }
  }, 200);
  onCleanup(() => {
    active = false;
    clearTimeout(timer);
  });
});

async function toggle() {
  if (open.value) {
    close();
    return;
  }
  search.value = "";
  page.value = 1;
  open.value = true;
  await nextTick();
  searchInput.value?.focus();
}

function close() {
  open.value = false;
  trigger.value?.focus();
}

function choose(item: RelationItem) {
  selected.value = item;
  emit("update:modelValue", item.id);
  close();
}

function searchChanged(event: Event) {
  search.value = (event.target as HTMLInputElement).value;
  page.value = 1;
}
</script>

<template>
  <div class="relative mt-1">
    <button
      :id="id"
      ref="trigger"
      type="button"
      :aria-expanded="open"
      :aria-controls="id + '-options'"
      class="flex w-full min-h-9 items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-left text-sm text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      @click="toggle"
    >
      <span class="truncate">{{ selectedLabel }}</span>
      <ChevronDown class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
    <div
      v-if="open"
      :id="id + '-options'"
      class="mt-1 space-y-2 rounded-md border border-input bg-popover p-2 text-popover-foreground shadow-sm"
      @keydown.esc.stop.prevent="close"
    >
      <input
        ref="searchInput"
        type="search"
        :aria-label="'Search ' + resource + ' by name, title or ID'"
        placeholder="Search by name, title or ID..."
        :value="search"
        class="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        @input="searchChanged"
      />
      <p v-if="loading" role="status" class="px-2 py-3 text-sm text-muted-foreground">Loading...</p>
      <p v-else-if="failed" role="alert" class="px-2 py-3 text-sm text-destructive">
        Unable to load records. Change the search or reopen the list to retry.
      </p>
      <p v-else-if="!items.length" role="status" class="px-2 py-3 text-sm text-muted-foreground">No records found.</p>
      <div v-else class="max-h-40 overflow-y-auto" role="group" aria-label="Available records">
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          :aria-pressed="item.id === modelValue"
          class="flex w-full items-center justify-between gap-2 rounded px-2 py-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @click="choose(item)"
        >
          <span class="truncate" :title="itemLabel(item)">{{ itemLabel(item) }}</span>
          <Check v-if="item.id === modelValue" class="size-4 shrink-0" aria-hidden="true" />
        </button>
      </div>
      <div
        v-if="!loading && !failed && total > limit"
        class="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs"
      >
        <button
          type="button"
          class="rounded px-2 py-1 hover:bg-accent disabled:opacity-40"
          :disabled="page === 1"
          @click="page--"
        >
          Previous
        </button>
        <span>Page {{ page }} of {{ Math.ceil(total / limit) }}</span>
        <button
          type="button"
          class="rounded px-2 py-1 hover:bg-accent disabled:opacity-40"
          :disabled="page * limit >= total"
          @click="page++"
        >
          Next
        </button>
      </div>
    </div>
  </div>
</template>
