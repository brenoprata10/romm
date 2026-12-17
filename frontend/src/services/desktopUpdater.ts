import { invoke } from "@tauri-apps/api/core";
import { isRommateDesktop } from "@/services/desktopServer";

export interface DesktopUpdateProgress {
  phase: string;
  progress: number | null;
}

function progressPercent(downloaded: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((downloaded / total) * 100)));
}

/** Check and install an update, resolving false when none is available. */
export async function checkAndInstallDesktopUpdate(
  onProgress: (progress: DesktopUpdateProgress) => void,
): Promise<boolean> {
  if (!isRommateDesktop()) return false;

  const { check } = await import("@tauri-apps/plugin-updater");
  const update = await check();
  if (!update) return false;

  let total = 0;
  let downloaded = 0;
  onProgress({ phase: "Downloading update", progress: null });

  await update.downloadAndInstall((event) => {
    switch (event.event) {
      case "Started":
        total = event.data.contentLength ?? 0;
        downloaded = 0;
        onProgress({
          phase: "Downloading update",
          progress: progressPercent(downloaded, total),
        });
        break;
      case "Progress":
        downloaded += event.data.chunkLength;
        onProgress({
          phase: "Downloading update",
          progress: progressPercent(downloaded, total),
        });
        break;
      case "Finished":
        onProgress({ phase: "Installing update", progress: 100 });
        break;
    }
  });

  onProgress({ phase: "Restarting Rommate", progress: 100 });
  await invoke("command_restart_app");
  return true;
}
