<script setup lang="ts">
import { computed } from "vue";
import rommateAppIcon from "../../../assets/rommate/rommate-app-icon.png";

const props = withDefaults(
  defineProps<{
    progress: number | null;
    phase?: string;
  }>(),
  {
    phase: "Downloading update",
  },
);

const percent = computed(() =>
  props.progress == null || !Number.isFinite(props.progress)
    ? null
    : Math.max(0, Math.min(100, Math.round(props.progress))),
);
</script>

<template>
  <main class="update-screen" aria-label="Rommate update">
    <div class="update-screen__content">
      <div class="update-screen__orb" aria-hidden="true">
        <img
          class="update-screen__app-icon"
          :src="rommateAppIcon"
          alt=""
        />
      </div>

      <div class="update-screen__wordmark">
        <div class="update-screen__rule" />
        <h1>UPDATING...</h1>
      </div>
    </div>

    <div
      class="update-screen__status"
      role="progressbar"
      :aria-label="phase"
      :aria-valuenow="percent ?? undefined"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuetext="percent == null ? phase : `${phase} ${percent}%`"
    >
      <span>{{ phase }}</span>
      <span v-if="percent != null">{{ percent }}%</span>
    </div>
  </main>
</template>

<style scoped>
.update-screen {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  min-height: max(100vh, 540px);
  overflow: hidden;
  place-items: center;
  background: #07080e;
  color: #b8b8c0;
  isolation: isolate;
}

.update-screen__content {
  display: flex;
  width: min(56vw, 1080px);
  flex-direction: column;
  align-items: center;
  gap: clamp(22px, 3.4vh, 52px);
  transform: translateY(-1.5vh);
}

.update-screen__orb {
  position: relative;
  display: grid;
  width: min(54vw, 52vh, 1032px);
  min-width: 240px;
  aspect-ratio: 1;
  overflow: hidden;
  place-items: center;
  border: 1px solid rgb(150 151 163 / 10%);
  border-radius: 50%;
  background:
    radial-gradient(
      circle at 44% 34%,
      rgb(113 114 128 / 18%),
      rgb(35 36 47 / 16%) 53%,
      rgb(11 12 19 / 30%) 74%
    ),
    #0a0b12;
  box-shadow:
    inset 0 0 90px rgb(0 0 0 / 50%),
    0 0 100px rgb(56 57 75 / 5%);
  animation: orb-breathe 6s ease-in-out infinite;
}

.update-screen__orb::before,
.update-screen__orb::after {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  content: "";
  pointer-events: none;
}

.update-screen__orb::before {
  z-index: 1;
  background: repeating-linear-gradient(
    to bottom,
    rgb(178 179 190 / 17%) 0 5px,
    transparent 5px 11px
  );
  animation: scanline-drift 8s linear infinite;
}

.update-screen__orb::after {
  background: linear-gradient(
    135deg,
    transparent 35%,
    rgb(3 4 10 / 30%) 35% 56%,
    transparent 56%
  );
}

.update-screen__app-icon {
  width: 88%;
  aspect-ratio: 1;
  border-radius: 50%;
  object-fit: contain;
  filter: grayscale(1) contrast(2.6) brightness(0.72);
  opacity: 0.3;
  mix-blend-mode: screen;
}

.update-screen__wordmark {
  width: 100%;
  color: #5e5f69;
  text-align: center;
}

.update-screen__rule {
  height: 5px;
  margin-bottom: 6px;
  background: #393a42;
}

.update-screen__wordmark h1 {
  margin: 0;
  font-size: clamp(38px, 7.5vw, 148px);
  font-weight: 400;
  letter-spacing: 0.095em;
  line-height: 1.1;
  text-shadow: 0 1px 0 rgb(255 255 255 / 3%);
}

.update-screen__status {
  position: absolute;
  bottom: max(22px, env(safe-area-inset-bottom));
  left: 50%;
  display: flex;
  max-width: calc(100vw - 32px);
  align-items: center;
  gap: 0.35em;
  padding: 9px 13px;
  border-radius: 999px;
  background: rgb(0 0 0 / 55%);
  color: #bdbdc4;
  font-size: clamp(12px, 1.25vw, 20px);
  line-height: 1.2;
  white-space: nowrap;
  transform: translateX(-50%);
}

@keyframes orb-breathe {
  0%,
  100% {
    filter: brightness(0.92);
    transform: scale(0.995);
  }
  50% {
    filter: brightness(1.08);
    transform: scale(1);
  }
}

@keyframes scanline-drift {
  to {
    background-position-y: 11px;
  }
}

@media (max-width: 600px) {
  .update-screen__content {
    width: min(84vw, 540px);
  }

  .update-screen__orb {
    width: min(78vw, 52vh, 520px);
  }

  .update-screen__wordmark h1 {
    font-size: clamp(32px, 9vw, 56px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .update-screen__orb,
  .update-screen__orb::before {
    animation: none;
  }
}
</style>
