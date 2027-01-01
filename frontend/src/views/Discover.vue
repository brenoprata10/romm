<script setup lang="ts">
import { useIntersectionObserver } from "@vueuse/core";
import { nextTick, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import rommateAppIcon from "../../assets/rommate/rommate-app-icon.png";
import { GameCard } from "@/components/GameCard";
import CardRow from "@/components/shared/CardRow.vue";
import PageHeader from "@/components/shared/PageHeader.vue";
import { useWebpSupport } from "@/composables/useWebpSupport";
import { RIcon } from "@/lib";
import { isRommateDesktop } from "@/services/desktopServer";
import {
  getRandomSuggestionSection,
  type SuggestionSection,
} from "@/services/suggestionSections";

const { t } = useI18n();
const isDesktop = isRommateDesktop();
const { supportsWebp } = useWebpSupport();
const SUGGESTION_SECTION_LIMIT = 20;
const SINGLE_USE_SUGGESTION_KINDS = new Set([
  "favorite",
  "retroachievements",
  "verified",
]);
const suggestionSections = ref<SuggestionSection[]>([]);
const fetchingSuggestionSection = ref(false);
const suggestionFeedEnded = ref(false);
const suggestionSentinel = ref<HTMLElement | null>(null);
const SUGGESTION_ROOT_MARGIN = 400;

function sentinelIsNearViewport() {
  const sentinel = suggestionSentinel.value;
  if (!sentinel) return false;
  const rect = sentinel.getBoundingClientRect();
  return (
    rect.top <= window.innerHeight + SUGGESTION_ROOT_MARGIN &&
    rect.bottom >= -SUGGESTION_ROOT_MARGIN
  );
}

async function loadNextSuggestionSection() {
  if (
    !isDesktop ||
    fetchingSuggestionSection.value ||
    suggestionFeedEnded.value ||
    suggestionSections.value.length >= SUGGESTION_SECTION_LIMIT
  ) {
    return;
  }

  fetchingSuggestionSection.value = true;
  let addedSection = false;
  try {
    const previousKind = suggestionSections.value.at(-1)?.kind;
    const excludedKinds = new Set(
      suggestionSections.value
        .map(({ kind }) => kind)
        .filter((kind) => SINGLE_USE_SUGGESTION_KINDS.has(kind)),
    );
    if (previousKind) excludedKinds.add(previousKind);
    const section = await getRandomSuggestionSection([...excludedKinds]);
    if (section) {
      suggestionSections.value.push(section);
      addedSection = true;
    }
    else suggestionFeedEnded.value = true;
  } catch {
    // The sentinel can retry after leaving and re-entering the viewport.
  } finally {
    fetchingSuggestionSection.value = false;
  }

  // IntersectionObserver only reports threshold crossings. If appending a
  // short section leaves the sentinel inside the prefetch band, it won't
  // produce another crossing, so keep filling until the sentinel moves out.
  if (addedSection) {
    await nextTick();
    if (sentinelIsNearViewport()) void loadNextSuggestionSection();
  }
}

const suggestionObserver = useIntersectionObserver(
  suggestionSentinel,
  ([entry]) => {
    if (entry?.isIntersecting) void loadNextSuggestionSection();
  },
  { rootMargin: `${SUGGESTION_ROOT_MARGIN}px 0px` },
);

onMounted(() => {
  if (isDesktop && !suggestionObserver.isSupported.value) {
    void loadNextSuggestionSection();
  }
});
</script>

<template>
  <main class="r-discover">
    <PageHeader
      :title="t('common.discover')"
      class="r-discover__header"
    />
    <div class="r-discover__sections">
      <CardRow
        v-for="(section, sectionIndex) in suggestionSections"
        :key="`suggestion-${sectionIndex}-${section.kind}`"
        defer-until-near-viewport
        :title="section.title"
        :count="section.items.length"
      >
        <template #icon>
          <RIcon icon="mdi-lightbulb-on-outline" size="20" />
        </template>
        <GameCard
          v-for="(rom, i) in section.items"
          :key="`suggestion-${sectionIndex}-${rom.id}`"
          class="r-card-fade"
          :style="{ '--card-fade-i': i }"
          :rom="rom"
          :webp="supportsWebp"
        />
      </CardRow>

      <div
        v-if="
          isDesktop &&
          !suggestionFeedEnded &&
          suggestionSections.length < SUGGESTION_SECTION_LIMIT
        "
        ref="suggestionSentinel"
        class="r-discover__sentinel"
        aria-hidden="true"
      />
      <div
        v-if="
          isDesktop &&
          (suggestionFeedEnded ||
            suggestionSections.length >= SUGGESTION_SECTION_LIMIT)
        "
        class="r-discover__end"
      >
        <img :src="rommateAppIcon" alt="" class="r-discover__icon" />
        <p>{{ t("home.suggestions-finished") }}</p>
      </div>
    </div>
  </main>
</template>

<style scoped>
.r-discover {
  padding-top: calc(var(--r-page-head-band-offset, 0px) + var(--r-space-8));
  padding-bottom: 48px;
}

html[data-bp~="xs"] .r-discover {
  padding-top: calc(var(--r-page-head-band-offset, 0px) + var(--r-space-4));
}

.r-discover__sections {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.r-discover__header {
  padding-inline: var(--r-row-pad);
}

.r-discover__sentinel {
  min-height: 1px;
}

.r-discover__end {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--r-space-3);
  padding: var(--r-space-8) var(--r-space-6);
  color: var(--r-color-fg-secondary);
  text-align: center;
}

.r-discover__end p {
  margin: 0;
  font-size: var(--r-font-size-sm);
}

.r-discover__icon {
  width: 56px;
  height: 56px;
  border-radius: var(--r-radius-md);
}
</style>
