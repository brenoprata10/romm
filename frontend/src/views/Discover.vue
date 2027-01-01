<script setup lang="ts">
import { useIntersectionObserver } from "@vueuse/core";
import { nextTick, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import rommateAppIcon from "../../assets/rommate/rommate-app-icon.png";
import { GameCard } from "@/components/GameCard";
import CardRow from "@/components/shared/CardRow.vue";
import PageHeader from "@/components/shared/PageHeader.vue";
import PlatformIcon from "@/components/shared/PlatformIcon.vue";
import { useWebpSupport } from "@/composables/useWebpSupport";
import { RIcon } from "@/lib";
import { isRommateDesktop } from "@/services/desktopServer";
import { useDiscoverStore } from "@/stores/discover";
import { getSuggestionSectionIcon } from "@/utils/suggestionSectionIcon";
import { storeToRefs } from "pinia";

const { t } = useI18n();
const isDesktop = isRommateDesktop();
const { supportsWebp } = useWebpSupport();
const discoverStore = useDiscoverStore();
const {
  sections: suggestionSections,
  ended: suggestionFeedEnded,
  ready,
  atSectionLimit,
} = storeToRefs(discoverStore);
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
    !ready.value ||
    discoverStore.fetching ||
    suggestionFeedEnded.value ||
    atSectionLimit.value
  ) {
    return;
  }

  const before = suggestionSections.value.length;
  await discoverStore.loadNextSection();

  // IntersectionObserver only reports threshold crossings. If appending a
  // short section leaves the sentinel inside the prefetch band, it won't
  // produce another crossing, so keep filling until the sentinel moves out.
  if (suggestionSections.value.length > before) {
    await nextTick();
    if (sentinelIsNearViewport()) void loadNextSuggestionSection();
  }
}

const suggestionObserver = useIntersectionObserver(
  suggestionSentinel,
  ([entry]) => {
    if (entry?.isIntersecting && ready.value) void loadNextSuggestionSection();
  },
  { rootMargin: `${SUGGESTION_ROOT_MARGIN}px 0px` },
);

onMounted(async () => {
  await discoverStore.prepareForVisit();
  if (
    isDesktop &&
    (!suggestionObserver.isSupported.value || sentinelIsNearViewport())
  ) {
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
          <template
            v-for="sectionIcon in [getSuggestionSectionIcon(section)]"
            :key="sectionIndex"
          >
            <PlatformIcon
              v-if="sectionIcon.type === 'platform'"
              :slug="sectionIcon.slug"
              :size="20"
              :show-tooltip="false"
            />
            <RIcon v-else :icon="sectionIcon.icon" size="20" />
          </template>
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
          !atSectionLimit
        "
        ref="suggestionSentinel"
        class="r-discover__sentinel"
        aria-hidden="true"
      />
      <div
        v-if="
          isDesktop &&
          (suggestionFeedEnded || atSectionLimit)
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
