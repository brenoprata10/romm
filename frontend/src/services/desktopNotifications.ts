import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import i18n from "@/locales";
import { emitter } from "@/plugins";
import { isRommateDesktop } from "@/services/desktopServer";

let isWindowFocused = true;
let focusListenerAttached = false;

export async function initializeDesktopNotifications(): Promise<void> {
  if (!isRommateDesktop() || focusListenerAttached) return;

  try {
    const appWindow = getCurrentWindow();
    isWindowFocused = await appWindow.isFocused();
    await appWindow.onFocusChanged(({ payload }) => {
      isWindowFocused = payload;
    });
    focusListenerAttached = true;
  } catch {
    console.error("Could not track whether the Rommate window is focused.");
  }
}

export async function notifyRomDownloadCompleted(name: string): Promise<void> {
  const message = i18n.global.t("play.native-rom-downloaded", { name });

  if (isWindowFocused) {
    emitter.emit("snackbarShow", {
      msg: message,
      color: "success",
      icon: "mdi-check-circle-outline",
    });
    return;
  }

  try {
    await invoke("plugin:notification|notify", {
      options: { title: "Rommate", body: message },
    });
  } catch {
    console.error("Could not send the ROM download notification.");
  }
}
