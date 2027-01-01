<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { GameCard } from "@/components/GameCard";
import type { SimpleRom } from "@/stores/roms";
import storeAuth from "@/stores/auth";
import { earnedAchievementKeys, isAchievementEarned } from "@/utils/achievements";

const props = defineProps<{ rom: SimpleRom; webp?: boolean }>();
const { t } = useI18n();
const authStore = storeAuth();

const achievements = computed(() =>
  [...(props.rom.merged_ra_metadata?.achievements ?? [])]
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)),
);
const progression = computed(() =>
  props.rom.ra_id == null
    ? undefined
    : authStore.user?.ra_progression?.results?.find(
        ({ rom_ra_id }) => rom_ra_id === props.rom.ra_id,
      ),
);
const earnedKeys = computed(() =>
  earnedAchievementKeys(progression.value?.earned_achievements ?? []),
);
const earnedCount = computed(
  () => achievements.value.filter((achievement) =>
    isAchievementEarned(achievement, earnedKeys.value),
  ).length,
);
const completion = computed(() =>
  achievements.value.length
    ? Math.round((earnedCount.value / achievements.value.length) * 100)
    : 0,
);
const previewAchievements = computed(() => achievements.value.slice(0, 4));

function achievementBadgeUrl(achievement: (typeof achievements.value)[number]) {
  const earned = isAchievementEarned(achievement, earnedKeys.value);
  return (
    (earned
      ? achievement.badge_path || achievement.badge_url
      : achievement.badge_path_lock || achievement.badge_url_lock) ||
    achievement.badge_path ||
    achievement.badge_url ||
    ""
  );
}
</script>

<template>
  <article
    class="r-discover-ra-game"
    :class="{ 'r-discover-ra-game--empty': !achievements.length }"
  >
    <GameCard
      :rom="rom"
      :webp="webp"
      :show-platform-icon="false"
      :show-title="false"
    />

    <div class="r-discover-ra-game__details">
      <template v-if="achievements.length">
        <div class="r-discover-ra-game__progress">
          <div
            class="r-discover-ra-game__bar"
            role="progressbar"
            :aria-valuenow="earnedCount"
            :aria-valuemin="0"
            :aria-valuemax="achievements.length"
            :aria-label="`${earnedCount}/${achievements.length} unlocked`"
          >
            <span :style="{ width: `${completion}%` }" />
          </div>
          <span class="r-discover-ra-game__count">
            {{ earnedCount }}/{{ achievements.length }} {{ t("rom.achievements-earned") }}
          </span>
        </div>

        <div class="r-discover-ra-game__achievements">
          <article
            v-for="(achievement, index) in previewAchievements"
            :key="achievement.ra_id ?? achievement.title ?? index"
            class="r-discover-ra-game__achievement"
            :class="{
              'r-discover-ra-game__achievement--earned': isAchievementEarned(achievement, earnedKeys),
            }"
          >
            <img
              v-if="achievementBadgeUrl(achievement)"
              class="r-discover-ra-game__badge"
              :src="achievementBadgeUrl(achievement)"
              alt=""
              loading="lazy"
            />
            <span class="r-discover-ra-game__achievement-copy">
              <strong>{{ achievement.title }}</strong>
              <span>{{ achievement.description }}</span>
            </span>
          </article>
        </div>
      </template>
      <p v-else class="r-discover-ra-game__empty">
        {{ t("rom.achievements-no-data") }}
      </p>
    </div>
  </article>
</template>

<style scoped>
.r-discover-ra-game {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 0 0 auto;
  min-width: 0;
}

.r-discover-ra-game__details {
  box-sizing: border-box;
  flex: 0 0 41rem;
  max-width: 41rem;
  min-width: 0;
}

.r-discover-ra-game--empty .r-discover-ra-game__details {
  flex-basis: 18rem;
}
.r-discover-ra-game__empty {
  margin: 0;
  color: var(--r-color-fg-muted);
  font-size: 13px;
}

.r-discover-ra-game__progress {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  margin-bottom: 12px;
}

.r-discover-ra-game__bar {
  width: 100%;
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--r-color-fg-muted) 24%, transparent);
}

.r-discover-ra-game__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--r-color-romm-gold);
  transition: width 180ms ease;
}

.r-discover-ra-game__count {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  font-weight: var(--r-font-weight-semibold);
}

.r-discover-ra-game__achievements {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.r-discover-ra-game__achievement {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  color: var(--r-color-fg-secondary);
}

.r-discover-ra-game__badge {
  width: 40px;
  height: 40px;
  flex: 0 0 40px;
  border-radius: 7px;
  object-fit: cover;
  filter: grayscale(1);
  opacity: 0.7;
}

.r-discover-ra-game__achievement--earned .r-discover-ra-game__badge {
  filter: none;
  opacity: 1;
}

.r-discover-ra-game__achievement-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  max-height: 100px;
  overflow: hidden;
}

.r-discover-ra-game__achievement-copy strong,
.r-discover-ra-game__achievement-copy > span {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.r-discover-ra-game__achievement-copy strong {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  line-height: 1.3;
}

.r-discover-ra-game__achievement-copy > span {
  color: var(--r-color-fg-muted);
  font-size: 12px;
  line-height: 1.45;
}

@media (max-width: 720px) {
  .r-discover-ra-game {
    align-items: start;
    gap: 12px;
  }

  .r-discover-ra-game__details {
    flex: 1 0 calc(100vw - 130px - 12px - var(--r-row-pad) - var(--r-row-pad));
    max-width: none;
  }

  .r-discover-ra-game--empty .r-discover-ra-game__details {
    flex-basis: calc(100vw - 130px - 12px - var(--r-row-pad) - var(--r-row-pad));
  }

  .r-discover-ra-game__progress {
    gap: 6px;
    margin-bottom: 12px;
  }

  .r-discover-ra-game__achievements {
    grid-template-columns: 1fr;
    gap: 10px;
  }
}
</style>
