<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import CachedPlatformIcon from "@/components/shared/CachedPlatformIcon.vue";
import GameCover from "@/components/shared/GameCover.vue";
import { RButton, RProgressLinear } from "@/lib";
import { ROUTES } from "@/plugins/router";
import { useNativeDownloadsStore } from "@/stores/nativeDownloads";
import type { NativeRomDownload } from "@/stores/nativeDownloads";
import { formatBytes } from "@/utils";
import WidgetCard from "./WidgetCard.vue";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const nativeDownloads = useNativeDownloadsStore();

const activeDownloads = computed(() =>
  Object.values(nativeDownloads.downloads),
);

function downloadTitle(download: NativeRomDownload): string {
  return download.rom.name || download.rom.fs_name;
}

function downloadedLabel(download: NativeRomDownload): string {
  const { downloaded, rom } = download;
  const amount = formatBytes(downloaded, downloaded >= 1024 ** 3 ? 2 : 0);
  if (rom.fs_size_bytes <= 0) return amount;
  const total = formatBytes(
    rom.fs_size_bytes,
    rom.fs_size_bytes >= 1024 ** 3 ? 2 : 0,
  );
  return `${amount} / ${total}`;
}

function speedLabel(download: NativeRomDownload): string {
  if (download.event === "waiting") return t("common.waiting");
  if (download.event !== "progress") return t("common.loading");
  return `${formatBytes(download.speed * 1024 ** 2, 0)}/s`;
}

function isIndeterminate(download: NativeRomDownload): boolean {
  return (
    (download.event !== "progress" && download.event !== "finished") ||
    (download.rom.fs_size_bytes <= 0 && download.progress === 0)
  );
}

function downloadActionLabel(download: NativeRomDownload): string {
  if (download.event === "finished") return t("common.dismiss");
  return `${t("common.cancel")} ${t("common.download").toLowerCase()}`;
}

function closeDownload(download: NativeRomDownload): void {
  if (download.event === "finished") {
    nativeDownloads.dismissDownload(download.id);
    return;
  }
  void nativeDownloads.cancelDownload(download.id).catch(() => {
    console.error("[download] Could not cancel the native ROM download.");
  });
}
</script>

<template>
  <div v-if="activeDownloads.length" class="r-widget-downloads">
    <div
      v-for="(download, index) in activeDownloads"
      :key="download.id"
      class="r-widget-downloads__item r-asset-fade"
      :style="{ '--asset-fade-i': index }"
    >
      <WidgetCard :title="t('home.widget-active-download')" width="270px">
        <template #action>
          <RButton
            variant="text"
            size="x-small"
            icon="mdi-close"
            :tooltip="downloadActionLabel(download)"
            :aria-label="downloadActionLabel(download)"
            @click="closeDownload(download)"
          />
        </template>
        <div class="r-widget-downloads__body">
          <router-link
            class="r-widget-downloads__game"
            :to="{ name: ROUTES.ROM, params: { rom: download.rom.id } }"
          >
            <GameCover
              :rom="download.rom"
              :title="downloadTitle(download)"
              :identified="download.rom.is_identified"
              class="r-widget-downloads__cover"
              responsive
            />
            <div class="r-widget-downloads__info">
              <div class="r-widget-downloads__name">
                {{ downloadTitle(download) }}
              </div>
              <div class="r-widget-downloads__platform">
                <CachedPlatformIcon
                  :slug="download.rom.platform_slug"
                  :name="download.rom.platform_display_name"
                  :size="14"
                />
                <span>{{ download.rom.platform_display_name }}</span>
              </div>
            </div>
          </router-link>
          <div class="r-widget-downloads__status">
            <span>{{ downloadedLabel(download) }}</span>
            <span v-if="download.event !== 'finished'">
              {{ speedLabel(download) }}
            </span>
            <span
              v-else
              class="r-widget-downloads__complete r-asset-fade"
              :style="{ '--asset-fade-i': 0 }"
            >
              {{ t("settings.completed") }}
            </span>
          </div>
          <RProgressLinear
            v-if="!isIndeterminate(download)"
            :model-value="download.progress"
            :color="download.event === 'finished' ? 'success' : 'primary'"
            :aria-label="downloadTitle(download)"
            :height="4"
          />
        </div>
      </WidgetCard>
    </div>
  </div>
</template>

<style scoped>
.r-widget-downloads {
  display: flex;
  gap: 14px;
  width: max-content;
}

.r-widget-downloads__item {
  flex: 0 0 auto;
}

.r-widget-downloads__body {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  justify-content: space-between;
  gap: 3px;
}

.r-widget-downloads__game {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  border-radius: var(--r-radius-sm);
  color: inherit;
  text-decoration: none;
}

.r-widget-downloads__game .r-widget-downloads__cover {
  width: auto;
  height: 48px;
  flex-shrink: 0;
  --r-cover-radius: var(--r-radius-sm);
}

.r-widget-downloads__info {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
  overflow: hidden;
}

.r-widget-downloads__name {
  overflow: hidden;
  color: var(--r-color-fg);
  font-size: 12.5px;
  font-weight: var(--r-font-weight-semibold);
  line-height: 1.2;
  text-overflow: ellipsis;
  transition: color var(--r-motion-fast) var(--r-motion-ease-out);
  white-space: nowrap;
}

html:not([data-input="pad"])
  .r-widget-downloads__game:hover
  .r-widget-downloads__name,
.r-widget-downloads__game:focus-visible .r-widget-downloads__name {
  color: var(--r-color-brand-primary);
}

.r-widget-downloads__platform {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  color: var(--r-color-fg-muted);
  font-size: 11px;
}

.r-widget-downloads__platform span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.r-widget-downloads__status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--r-color-fg-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.r-widget-downloads__complete {
  display: inline-flex;
  align-items: center;
  color: var(--r-color-success);
  font-weight: var(--r-font-weight-semibold);
}
</style>
