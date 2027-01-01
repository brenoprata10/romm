import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { isRommateDesktop, getRommTarget } from "@/services/desktopServer";
import {
  getRandomSuggestionSection,
  type SuggestionSection,
} from "@/services/suggestionSections";
import storeAuth from "@/stores/auth";
import { uuidv7 } from "@/utils/uuid";

export const DISCOVER_SECTION_LIMIT = 20;
const CACHE_TTL_MS = 10 * 60 * 1000;
const STORAGE_PREFIX = "romm:discover:sections:v1";
const SINGLE_USE_KINDS = new Set(["favorite", "retroachievements", "verified"]);

interface PersistedDiscoverFeed {
  version: 1;
  id: string;
  sections: SuggestionSection[];
  ended: boolean;
  lastFetchedAt: number;
}

function hash(value: string): string {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    result = Math.imul(result ^ value.charCodeAt(index), 0x01000193);
  }
  return (result >>> 0).toString(16);
}

function isSuggestionSection(value: unknown): value is SuggestionSection {
  if (!value || typeof value !== "object") return false;
  const section = value as Partial<SuggestionSection>;
  return (
    typeof section.title === "string" &&
    typeof section.kind === "string" &&
    Array.isArray(section.items)
  );
}

export const useDiscoverStore = defineStore("discover", () => {
  const sections = ref<SuggestionSection[]>([]);
  const ended = ref(false);
  const lastFetchedAt = ref(0);
  const ready = ref(false);
  const fetching = ref(false);
  const sectionCount = computed(() => sections.value.length);
  const atSectionLimit = computed(
    () => sections.value.length >= DISCOVER_SECTION_LIMIT,
  );
  let feedId = uuidv7();
  let activeStorageKey: string | null = null;
  let inFlight: Promise<void> | null = null;

  function storageKey(): string {
    const userId = storeAuth().user?.id ?? "anonymous";
    const server = getRommTarget() ?? "browser";
    return `${STORAGE_PREFIX}.${hash(`${server}:${userId}`)}`;
  }

  function clearFeed() {
    sections.value = [];
    ended.value = false;
    lastFetchedAt.value = 0;
  }

  function persist() {
    if (typeof localStorage === "undefined" || !activeStorageKey) return;
    const payload: PersistedDiscoverFeed = {
      version: 1,
      id: feedId,
      sections: sections.value,
      ended: ended.value,
      lastFetchedAt: lastFetchedAt.value,
    };
    try {
      localStorage.setItem(activeStorageKey, JSON.stringify(payload));
    } catch (error) {
      console.error("[discover] Could not persist sections.", error);
    }
  }

  function restore(key: string) {
    clearFeed();
    activeStorageKey = key;
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const payload = JSON.parse(raw) as Partial<PersistedDiscoverFeed>;
      if (
        payload.version !== 1 ||
        typeof payload.id !== "string" ||
        !Array.isArray(payload.sections) ||
        typeof payload.ended !== "boolean" ||
        typeof payload.lastFetchedAt !== "number" ||
        !Number.isFinite(payload.lastFetchedAt)
      ) {
        localStorage.removeItem(key);
        return;
      }
      feedId = payload.id;
      sections.value = payload.sections
        .filter(isSuggestionSection)
        .slice(0, DISCOVER_SECTION_LIMIT);
      ended.value = payload.ended;
      lastFetchedAt.value = payload.lastFetchedAt;
    } catch {
      localStorage.removeItem(key);
    }
  }

  async function prepareForVisit() {
    const key = storageKey();
    if (activeStorageKey !== key) restore(key);
    if (
      lastFetchedAt.value > 0 &&
      Date.now() - lastFetchedAt.value >= CACHE_TTL_MS
    ) {
      clearFeed();
      if (typeof localStorage !== "undefined") localStorage.removeItem(key);
    }
    ready.value = true;
  }

  async function loadNextSection() {
    if (inFlight) return inFlight;
    if (
      !ready.value ||
      !isRommateDesktop() ||
      ended.value ||
      atSectionLimit.value
    ) {
      return;
    }

    fetching.value = true;
    inFlight = (async () => {
      try {
        const previousKind = sections.value.at(-1)?.kind;
        const excludedKinds = new Set(
          sections.value
            .map(({ kind }) => kind)
            .filter((kind) => SINGLE_USE_KINDS.has(kind)),
        );
        if (previousKind) excludedKinds.add(previousKind);
        const section = await getRandomSuggestionSection([...excludedKinds]);
        if (section) sections.value.push(section);
        else ended.value = true;
        lastFetchedAt.value = Date.now();
        persist();
      } catch {
        // Keep the timestamp unchanged so a later visit or sentinel can retry.
      } finally {
        fetching.value = false;
        inFlight = null;
      }
    })();
    return inFlight;
  }

  return {
    sections,
    ended,
    ready,
    fetching,
    sectionCount,
    atSectionLimit,
    prepareForVisit,
    loadNextSection,
  };
});
