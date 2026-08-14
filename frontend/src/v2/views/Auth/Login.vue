<script setup lang="ts">
// Login — thin orchestrator. Two mutually exclusive panels gated by
// `forgotMode`, each animated in/out with RExpandTransition. Login +
// OIDC sit together; the reset form replaces them when the user clicks
// "forgot password".
import { RDivider, RExpandTransition, RBtn, RTextField } from "@v2/lib";
import { onMounted, ref } from "vue";
import storeHeartbeat from "@/stores/heartbeat";
import LoginForm from "@/v2/components/Auth/LoginForm.vue";
import OIDCButton from "@/v2/components/Auth/OIDCButton.vue";
import ResetForm from "@/v2/components/Auth/ResetForm.vue";
import AuthCard from "@/v2/components/shared/AuthCard.vue";
import identityApi from "@/services/api/identity";

const heartbeatStore = storeHeartbeat();

const {
  OIDC: {
    ENABLED: oidcEnabled,
    AUTOLOGIN: oidcAutologin,
    PROVIDER: oidcProvider,
  },
  FRONTEND: { DISABLE_USERPASS_LOGIN: loginDisabled },
} = heartbeatStore.value;

const forgotMode = ref(false);
const rommTarget = ref<string | null>(localStorage.getItem("rommTarget"))
const url = ref("");
const loginFormRef = ref<InstanceType<typeof LoginForm> | null>(null);
const oidcButtonRef = ref<InstanceType<typeof OIDCButton> | null>(null);

onMounted(() => {
  if (oidcEnabled && oidcAutologin) {
    oidcButtonRef.value?.login();
  }
});

async function setRommTarget() {
  await identityApi.setRommTarget(url.value);
  rommTarget.value = url.value;
  localStorage.setItem("rommTarget", url.value)
}

</script>

<template>
  <AuthCard>
    <!-- Romm Set Target panel -->
    <RExpandTransition>
      <div v-show="!rommTarget">
        <RTextField
          v-model="url"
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
          @click="setRommTarget()"
        >
          Continue
        </RBtn>
      </div>
    </RExpandTransition>
    <!-- Login + OIDC panel -->
    <RExpandTransition>
      <div v-show="!forgotMode && rommTarget" class="r-v2-login__panel">
        <LoginForm
          v-if="!loginDisabled"
          ref="loginFormRef"
          :blocking="oidcButtonRef?.loading ?? false"
          @forgot="forgotMode = true"
        />

        <template v-if="oidcEnabled">
          <RDivider v-if="!loginDisabled" class="r-v2-login__or">
            <span>{{ $t("login.or") }}</span>
          </RDivider>
          <OIDCButton
            ref="oidcButtonRef"
            :provider="oidcProvider"
            :blocking="loginFormRef?.loggingIn ?? false"
          />
        </template>
      </div>
    </RExpandTransition>

    <!-- Forgot-password panel -->
    <RExpandTransition>
      <div v-show="forgotMode && !loginDisabled && rommTarget" class="r-v2-login__panel">
        <ResetForm @done="forgotMode = false" @cancel="forgotMode = false" />
      </div>
    </RExpandTransition>
  </AuthCard>
</template>

<style scoped>
.r-v2-login__panel {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-4);
}

.r-v2-login__or {
  margin: var(--r-space-3) 0;
  color: var(--r-color-fg-muted);
  font-size: var(--r-font-size-xs);
  text-transform: uppercase;
  letter-spacing: 0.1em;
}
</style>
