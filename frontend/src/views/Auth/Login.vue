<script setup lang="ts">
// Login: thin orchestrator. Two mutually exclusive panels gated by
// `forgotMode`, each animated in/out with RExpandTransition. Login +
// OIDC sit together; the reset form replaces them when the user clicks
// "forgot password".
import { onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import LoginForm from "@/components/Auth/LoginForm.vue";
import OIDCButton from "@/components/Auth/OIDCButton.vue";
import ResetForm from "@/components/Auth/ResetForm.vue";
import ServerCard from "@/components/Auth/Server.vue";
import AuthCard from "@/components/shared/AuthCard.vue";
import { RButton, RCheckbox, RDivider, RExpandTransition } from "@/lib";
import identityApi from "@/services/api/identity";
import { rememberAfterLogin } from "@/services/desktopAuth";
import {
  clearRommTarget,
  getRommTarget,
  isRommateDesktop,
} from "@/services/desktopServer";
import storeAuth from "@/stores/auth";
import storeHeartbeat from "@/stores/heartbeat";

const heartbeatStore = storeHeartbeat();
const authStore = storeAuth();
const route = useRoute();
const desktopApp = isRommateDesktop();
const rommTarget = getRommTarget();

const {
  OIDC: {
    ENABLED: oidcEnabled,
    AUTOLOGIN: oidcAutologin,
    PROVIDER: oidcProvider,
  },
  FRONTEND: { DISABLE_USERPASS_LOGIN: loginDisabled },
} = heartbeatStore.value;

const forgotMode = ref(false);
const showServerCard = ref(desktopApp && !rommTarget);
const rememberLogin = ref(true);
const loginFormRef = ref<InstanceType<typeof LoginForm> | null>(null);
const oidcButtonRef = ref<InstanceType<typeof OIDCButton> | null>(null);

function autoLoginWithOidc() {
  const bypassAutologin = route.query.bypass_autologin === "true";
  if (!authStore.user && oidcEnabled && oidcAutologin && !bypassAutologin) {
    oidcButtonRef.value?.login();
  }
}

onMounted(async () => {
  if (authStore.user) {
    return;
  }

  if (desktopApp && rommTarget) {
    try {
      await identityApi.setRommTarget(rommTarget);
    } catch {
      showServerCard.value = true;
      return;
    }
  }

  if (!showServerCard.value) {
    autoLoginWithOidc();
  }
});

function switchServer() {
  clearRommTarget();
  showServerCard.value = true;
  forgotMode.value = false;
}
</script>

<template>
  <AuthCard>
    <RExpandTransition>
      <div v-if="desktopApp && showServerCard">
        <ServerCard />
      </div>
    </RExpandTransition>

    <!-- Login + OIDC panel -->
    <RExpandTransition>
      <div v-show="!forgotMode && !showServerCard" class="r-login__panel">
        <RButton
          v-if="desktopApp"
          type="button"
          variant="plain"
          prepend-icon="mdi-server"
          @click="switchServer"
        >
          {{ $t("login.switch-server") }}
        </RButton>
        <LoginForm
          v-if="!loginDisabled"
          ref="loginFormRef"
          :blocking="oidcButtonRef?.loading ?? false"
          v-model:remember-login="rememberLogin"
          @forgot="forgotMode = true"
        />

        <template v-if="oidcEnabled">
          <RCheckbox
            v-if="desktopApp && loginDisabled"
            v-model="rememberLogin"
            :label="$t('login.remember-this-device')"
            class="r-login__remember"
            hide-details
          />
          <RDivider v-if="!loginDisabled" class="r-login__or">
            <span>{{ $t("common.or") }}</span>
          </RDivider>
          <OIDCButton
            ref="oidcButtonRef"
            :provider="oidcProvider"
            :blocking="loginFormRef?.loggingIn ?? false"
            :remember-login="rememberLogin"
          />
        </template>
      </div>
    </RExpandTransition>

    <!-- Forgot-password panel -->
    <RExpandTransition>
      <div
        v-show="forgotMode && !loginDisabled && !showServerCard"
        class="r-login__panel"
      >
        <ResetForm @done="forgotMode = false" @cancel="forgotMode = false" />
      </div>
    </RExpandTransition>
  </AuthCard>
</template>

<style scoped>
.r-login__panel {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-4);
}

.r-login__or {
  margin: var(--r-space-3) 0;
}

.r-login__remember {
  align-self: flex-start;
}
</style>
