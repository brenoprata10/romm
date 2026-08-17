<script setup lang="ts">

import { ref } from "vue";
import identityApi from "@/services/api/identity";
import { RBtn, RTextField } from "@v2/lib";

const emit = defineEmits<{ (e: "continue"): void }>();

const rommTarget = ref<string | null>(localStorage.getItem("settings.rommTarget"))

async function setRommTarget() {
  if (!rommTarget.value) {
    return
  }
  await identityApi.setRommTarget(rommTarget.value);
  localStorage.setItem("settings.rommTarget",rommTarget.value)
  emit('continue')
}

</script>

<template>
  <RTextField
    v-model="rommTarget"
    :label="'URL'"
    type="url"
    variant="underlined"
    autocomplete="url"
    name="url"
    prepend-inner-icon="mdi-web"
  />

  <RBtn
    type="button"
    variant="flat"
    color="primary"
    block
    prepend-icon="mdi-arrow-right"
    :disabled="!rommTarget"
    @click="setRommTarget()"
  >
    Continue
  </RBtn>
</template>

<style scoped>
.r-v2-url__panel {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-4);
}
</style>
