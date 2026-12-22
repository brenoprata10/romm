import "@mdi/font/css/materialdesignicons.css";
import { polyfillCountryFlagEmojis } from "country-flag-emoji-polyfill";
import flagFontUrl from "country-flag-emoji-polyfill/dist/TwemojiCountryFlags.woff2?url";
import { createApp, watch } from "vue";
import App from "@/RomM.vue";
import { setStorageUser } from "@/composables/useUserLocalStorage";
import { ChromeLabelsKey } from "@/lib/a11y/chromeLabels";
import { localesReady } from "@/locales";
import { registerPlugins } from "@/plugins";
import router from "@/plugins/router";
import {
  finishRememberedLogin,
  rememberAfterLogin,
} from "@/services/desktopAuth";
import { initializeDesktopNotifications } from "@/services/desktopNotifications";
import identityApi from "@/services/api/identity";
import { getRommTarget, isRommateDesktop } from "@/services/desktopServer";
import storeAuth from "@/stores/auth";
import storeConfig from "@/stores/config";
import storeHeartbeat from "@/stores/heartbeat";
import "@/styles/fonts.css";
import "@/styles/global.css";
import "@/styles/reset.css";
import "@/styles/scrollbar.css";
import { createChromeLabels } from "@/utils/chromeLabels";

// Recover from stale chunks after a redeploy: hashed asset names change, so
// a tab opened before the deploy 404s (or gets HTML) on its next lazy import
// and the page goes blank. One reload picks up the new asset manifest; the
// timestamp guard avoids a reload loop when an asset is genuinely missing.
const CHUNK_RELOAD_KEY = "romm-chunk-reload-at";

function reloadOnceForStaleChunk(url?: string): boolean {
  const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0);
  if (Date.now() - lastReload < 60_000) return false;
  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  if (url) {
    window.location.assign(url);
  } else {
    window.location.reload();
  }
  return true;
}

function isChunkLoadError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /error loading dynamically imported module|failed to fetch dynamically imported module|importing a module script failed|unable to preload css/i.test(
      error.message,
    )
  );
}

// Chromium on Windows has no flag emoji; load a self-hosted flag font there
// (first in the v2 font tokens) and mark <html> so CardFlags can align it.
if (polyfillCountryFlagEmojis("Twemoji Country Flags", flagFontUrl)) {
  document.documentElement.dataset.flagPolyfill = "";
}

window.addEventListener("vite:preloadError", (event) => {
  if (reloadOnceForStaleChunk()) event.preventDefault();
});

async function initializeData() {
  const heartbeatStore = storeHeartbeat();
  const authStore = storeAuth();
  const configStore = storeConfig();

  // Load initial data (config + heartbeat + user)
  await Promise.all([
    heartbeatStore.fetchHeartbeat(),
    authStore.fetchCurrentUser(),
    configStore.fetchConfig(),
  ]);
}

async function initializeDesktopServer(): Promise<boolean> {
  if (!isRommateDesktop()) {
    return true;
  }

  const target = getRommTarget();
  if (!target) {
    return false;
  }

  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await identityApi.setRommTarget(target);
      return true;
    } catch {
      if (attempt === 5) {
        console.error("Could not configure the RomM server proxy.");
        return false;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(1500, 100 * 2 ** attempt)),
      );
    }
  }

  return false;
}

async function initializeApp() {
  const app = createApp(App);
  await initializeDesktopNotifications();

  // Register pinia + i18n + emitter
  registerPlugins(app);

  // Sync, so stored preferences switch user before anything renders.
  const authStore = storeAuth();
  watch(() => authStore.user?.id ?? null, setStorageUser, {
    immediate: true,
    flush: "sync",
  });

  // Accessible names the v2 primitives render for their own controls.
  // Provided once, after i18n is registered.
  app.provide(ChromeLabelsKey, createChromeLabels());

  // Locale messages gate the router alongside the initial data: the guard
  // resolves the route title as soon as the router is installed, and with
  // messages still in flight it would set the raw key as the tab title.
  const desktopServerReady = await initializeDesktopServer();
  if (desktopServerReady) {
    await Promise.all([initializeData(), localesReady]);
    const authStore = storeAuth();
    if (authStore.user) {
      try {
        await finishRememberedLogin(authStore.scopes);
      } catch (error) {
        console.error("Could not save the RomM login for this device.", error);
      }
    } else {
      rememberAfterLogin(false);
    }
  } else {
    await localesReady;
  }

  // Route-level lazy imports fail outside vite's preload helper, so stale
  // chunks during navigation surface here instead of as vite:preloadError.
  router.onError((error, to) => {
    if (isChunkLoadError(error)) {
      reloadOnceForStaleChunk(to?.fullPath);
    }
  });

  app.use(router);

  app.mount("#app");
}

void initializeApp();
