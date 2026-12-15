<script setup lang="ts">
import { computed, ref } from "vue";
import { formatBytes } from "@/utils";

interface Props {
  progress: number;
  downloaded: number;
  total: number;
  indeterminate?: boolean;
  label: string;
  cancelLabel: string;
  size?: "small" | "default" | "large";
  width?: number | string | undefined;
}

const props = withDefaults(defineProps<Props>(), {
  indeterminate: false,
  size: "default",
  width: undefined,
});
const cancelHovered = ref(false);

const percentage = computed(() =>
  Math.max(0, Math.min(100, Math.round(props.progress || 0))),
);
function downloadSize(bytes: number): string {
  return formatBytes(bytes, bytes >= 1024 ** 3 ? 2 : 0);
}
const amountLabel = computed(() => {
  const downloaded = downloadSize(props.downloaded);
  if (props.total <= 0) return downloaded;
  const total = downloadSize(props.total);
  return `${downloaded} / ${total}`;
});
const valueText = computed(() => {
  if (props.indeterminate) return props.label;
  if (props.total > 0) {
    return `${percentage.value}%, ${formatBytes(props.downloaded)} of ${formatBytes(props.total)}`;
  }
  return `${percentage.value}%`;
});
const widthStyle = computed(() => ({
  "--download-action-width":
    typeof props.width === "number"
      ? `${props.width}px`
      : (props.width ?? "15rem"),
  "--download-progress": `${percentage.value}%`,
}));
</script>

<template>
  <div
    class="r-download-action"
    :class="`r-download-action--${size}`"
    :style="widthStyle"
  >
    <div
      class="r-download-action__meter"
      role="progressbar"
      :aria-label="label"
      :aria-valuemin="indeterminate ? undefined : 0"
      :aria-valuemax="indeterminate ? undefined : 100"
      :aria-valuenow="indeterminate ? undefined : percentage"
      :aria-valuetext="valueText"
      :aria-busy="indeterminate || undefined"
      :title="valueText"
    >
      <span
        class="r-download-action__fill"
        :class="{ 'r-download-action__fill--indeterminate': indeterminate }"
        aria-hidden="true"
      />
      <span class="r-download-action__sheen" aria-hidden="true" />
      <span class="r-download-action__amount" aria-hidden="true">
        {{ amountLabel }}
      </span>
    </div>
    <div
      class="r-download-action__cancel-zone"
      @mouseenter="cancelHovered = true"
      @mouseleave="cancelHovered = false"
    >
      <button
        type="button"
        class="r-download-action__cancel"
        :aria-label="cancelLabel"
        :title="cancelLabel"
        disabled
      >
        <span class="r-download-action__xmark" aria-hidden="true" />
      </button>
    </div>
    <div
      class="r-download-action__cancel-overlay"
      :class="{ 'r-download-action__cancel-overlay--visible': cancelHovered }"
      aria-hidden="true"
    >
      <span class="r-download-action__xmark" />
      <span>{{ cancelLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.r-download-action {
  position: relative;
  display: inline-flex;
  width: var(--download-action-width, 152px);
  height: 44px;
  flex: 0 0 auto;
  overflow: hidden;
  box-sizing: border-box;
  align-items: center;
  border: 1px solid var(--r-color-border-strong);
  border-radius: var(--r-radius-pill);
  background: var(--r-color-surface);
  color: var(--r-color-fg-secondary);
  backdrop-filter: blur(20px);
}

.r-download-action--default {
  height: 40px;
}

.r-download-action--small {
  height: 28px;
}

.r-download-action__meter {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.r-download-action__fill {
  position: absolute;
  z-index: 0;
  inset: 0 auto 0 0;
  width: var(--download-progress, 0%);
  background: color-mix(
    in srgb,
    var(--r-color-brand-primary-solid) 42%,
    var(--r-color-surface)
  );
  transition: width 260ms var(--r-motion-ease-out);
}

.r-download-action__sheen {
  position: absolute;
  z-index: 1;
  inset-block: 0;
  inset-inline-start: 0;
  width: 36%;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    transparent 0%,
    color-mix(in srgb, white 3%, transparent) 25%,
    color-mix(in srgb, white 16%, transparent) 50%,
    color-mix(in srgb, white 3%, transparent) 75%,
    transparent 100%
  );
  transform: translateX(-100%);
  animation: download-action-sheen 1.8s linear infinite;
}

.r-download-action__fill--indeterminate {
  width: 0;
  transition: none;
}

.r-download-action__amount {
  position: absolute;
  z-index: 2;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 0 8px;
  font-size: 13px;
  font-weight: var(--r-font-weight-semibold);
  font-variant-numeric: tabular-nums;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: opacity var(--r-motion-fast) var(--r-motion-ease-out);
}

.r-download-action--small .r-download-action__amount {
  font-size: 11px;
}

.r-download-action--default .r-download-action__amount {
  font-size: 13px;
}

.r-download-action--large .r-download-action__amount {
  font-size: 14px;
}

.r-download-action__cancel-zone {
  position: absolute;
  z-index: 3;
  inset-block: 0;
  inset-inline-end: 2px;
  display: grid;
  width: 22px;
  place-items: center;
}

.r-download-action__cancel {
  display: grid;
  width: 16px;
  height: 16px;
  place-items: center;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-pill);
  background: var(--r-color-surface);
  color: var(--r-color-fg-muted);
  cursor: not-allowed;
}

.r-download-action__xmark {
  position: relative;
  display: inline-block;
  width: 8px;
  height: 8px;
  flex: 0 0 8px;
}

.r-download-action__xmark::before,
.r-download-action__xmark::after {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 50%;
  width: 100%;
  height: 1.5px;
  border-radius: 1px;
  background: currentColor;
  content: "";
  transform: translate(-50%, -50%) rotate(45deg);
}

.r-download-action__xmark::after {
  transform: translate(-50%, -50%) rotate(-45deg);
}

.r-download-action--small .r-download-action__cancel {
  width: 14px;
  height: 14px;
}

.r-download-action--small .r-download-action__xmark {
  width: 7px;
  height: 7px;
  flex-basis: 7px;
}

.r-download-action__cancel-overlay {
  position: absolute;
  z-index: 4;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border-radius: inherit;
  background: var(--r-color-danger);
  color: white;
  opacity: 0;
  pointer-events: none;
  transition: opacity 140ms var(--r-motion-ease-out);
}

.r-download-action__cancel-overlay .r-download-action__xmark {
  width: 10px;
  height: 10px;
  flex-basis: 10px;
}

.r-download-action__cancel-overlay .r-download-action__xmark::before,
.r-download-action__cancel-overlay .r-download-action__xmark::after {
  height: 1.75px;
}

.r-download-action__cancel-overlay--visible {
  opacity: 1;
}

.r-download-action__cancel-overlay > span:last-child {
  font-size: 13px;
  font-weight: var(--r-font-weight-semibold);
  line-height: 1;
}

.r-download-action--small .r-download-action__cancel-overlay > span:last-child {
  font-size: 11px;
}

.r-download-action--large .r-download-action__cancel-overlay > span:last-child {
  font-size: 14px;
}

@keyframes download-action-sheen {
  from {
    transform: translateX(-110%);
  }
  to {
    transform: translateX(310%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .r-download-action__fill,
  .r-download-action__fill--indeterminate,
  .r-download-action__sheen,
  .r-download-action__cancel-overlay,
  .r-download-action__amount {
    animation: none;
    transition: none;
  }
}
</style>
