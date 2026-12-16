<script setup lang="ts">
import { ref, watch, onUnmounted, useId } from "vue";
import { Search } from "@lucide/vue";

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    searchMode?: "client" | "server";
    placeholder?: string;
  }>(),
  {
    modelValue: "",
    searchMode: "client",
    placeholder: "Search...",
  }
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
  "update:searchMode": [mode: "client" | "server"];
  search: [value: string];
}>();

const scopeId = useId();
const localValue = ref(props.modelValue);
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function onInput(e: Event) {
  const value = (e.target as HTMLInputElement).value;
  localValue.value = value;
  emit("update:modelValue", value);
  clearDebounce();
  debounceTimer = setTimeout(() => {
    emit("search", value);
  }, 300);
}

function clearSearch() {
  localValue.value = "";
  emit("update:modelValue", "");
  clearDebounce();
  emit("search", "");
}

function clearDebounce() {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

function onEsc() {
  clearSearch();
}

function switchMode(mode: "client" | "server") {
  emit("update:searchMode", mode);
  clearDebounce();
  emit("search", localValue.value);
}

watch(
  () => props.modelValue,
  val => {
    localValue.value = val;
  }
);

onUnmounted(() => {
  clearDebounce();
});
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
      <!-- Search scope -->
      <fieldset
        class="relative isolate grid min-w-0 shrink-0 grid-cols-2 rounded-xl border border-input bg-muted/50 p-1 shadow-xs"
        aria-label="Search scope"
        :aria-describedby="scopeId + '-description'"
      >
        <span aria-hidden="true" class="pointer-events-none absolute inset-1 grid grid-cols-2">
          <span
            class="rounded-lg bg-blue-600 shadow-sm motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
            :class="searchMode === 'server' ? 'translate-x-full' : 'translate-x-0'"
          />
        </span>
        <label
          v-for="option in [
            { value: 'client', label: 'Current page' },
            { value: 'server', label: 'All records' },
          ] as const"
          :key="option.value"
          class="relative z-10 min-w-0 cursor-pointer"
        >
          <input
            type="radio"
            :name="scopeId"
            :value="option.value"
            :checked="searchMode === option.value"
            class="peer sr-only"
            @change="switchMode(option.value)"
          />
          <span
            class="flex min-h-9 items-center justify-center whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-500 motion-safe:active:scale-[0.97]"
            :class="
              searchMode === option.value ? 'text-white' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            "
          >
            {{ option.label }}
          </span>
        </label>
      </fieldset>

      <!-- Search input -->
      <div class="relative w-full min-w-0 flex-1 max-w-md group" @keydown.esc="onEsc">
        <div
          class="flex items-center gap-2 rounded-xl border border-input bg-background px-3.5 py-0 shadow-xs transition-all duration-150 focus-within:border-blue-400 focus-within:ring-[3px] focus-within:ring-blue-400/20 dark:focus-within:border-blue-500 dark:focus-within:ring-blue-500/20"
        >
          <Search
            class="size-4 shrink-0 text-muted-foreground/60 group-focus-within:text-blue-500 transition-colors duration-150"
          />
          <input
            :value="localValue"
            @input="onInput"
            :placeholder="placeholder"
            aria-label="Search records"
            :aria-describedby="scopeId + '-description'"
            class="h-11 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/50"
          />
          <button
            v-if="localValue"
            class="flex items-center justify-center size-5 rounded-md text-muted-foreground/50 hover:text-foreground hover:bg-accent transition-colors duration-150"
            aria-label="Clear search"
            @click="clearSearch"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            >
              <line x1="2" y1="2" x2="10" y2="10" />
              <line x1="10" y1="2" x2="2" y2="10" />
            </svg>
          </button>
        </div>
      </div>
    </div>
    <p :id="scopeId + '-description'" role="status" class="text-xs text-muted-foreground">
      {{
        searchMode === "client" ? "Search only the records on this page." : "Search across all records in the database."
      }}
    </p>
  </div>
</template>
