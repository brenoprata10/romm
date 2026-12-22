import {
  getCurrentWindow,
  ProgressBarStatus,
  type ProgressBarState,
} from "@tauri-apps/api/window";
import { isRommateDesktop } from "@/services/desktopServer";

let progressUpdateQueue = Promise.resolve();

export function setDesktopDownloadProgress(
  progress: number | null,
  indeterminate = false,
): Promise<void> {
  if (!isRommateDesktop()) return Promise.resolve();

  let state: ProgressBarState;
  if (progress === null) {
    state = { status: ProgressBarStatus.None };
  } else if (indeterminate) {
    state = { status: ProgressBarStatus.Indeterminate };
  } else {
    state = {
      status: ProgressBarStatus.Normal,
      progress: Math.round(Math.min(100, Math.max(0, progress))),
    };
  }

  progressUpdateQueue = progressUpdateQueue
    .catch(() => undefined)
    .then(() => getCurrentWindow().setProgressBar(state))
    .catch(() => {
      console.error("Could not update native download progress.");
    });

  return progressUpdateQueue;
}
