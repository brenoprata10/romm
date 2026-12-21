import { Channel, invoke } from "@tauri-apps/api/core";

export type NativeDownloadEvent =
  | { event: "waiting"; id: string }
  | { event: "started"; id: string }
  | {
      event: "progress";
      id: string;
      downloaded: number;
      progress: number;
      speed: number;
    }
  | { event: "finished"; id: string }
  | { event: "cancelled"; id: string }
  | { event: "failed"; id: string };

const activeChannels = new Map<string, Channel<NativeDownloadEvent>>();

export async function isNativeRomDownloaded(
  fileName: string,
  platformSlug: string,
): Promise<boolean> {
  return invoke<boolean>("command_is_file_downloaded", {
    fileName,
    platformSlug,
  });
}

export async function deleteNativeRom(
  fileName: string,
  platformSlug: string,
): Promise<void> {
  await invoke<void>("command_delete_downloaded_rom", {
    fileName,
    platformSlug,
  });
}

export async function openNativeDownloadDirectory(
  platformSlug: string,
): Promise<void> {
  await invoke<void>("command_open_download_directory", { platformSlug });
}

export async function cancelNativeRomDownload(id: string): Promise<void> {
  await invoke<void>("command_cancel_download", { id });
}

export async function startNativeRomDownload(
  id: string,
  romId: number,
  onEvent: (event: NativeDownloadEvent) => void,
): Promise<void> {
  const channel = new Channel<NativeDownloadEvent>();
  activeChannels.set(id, channel);
  channel.onmessage = (event) => {
    onEvent(event);
    if (
      event.event === "finished" ||
      event.event === "cancelled" ||
      event.event === "failed"
    ) {
      activeChannels.delete(id);
    }
  };

  try {
    await invoke<void>("command_download_rom", {
      id,
      romId,
      onEvent: channel,
    });
  } catch (error) {
    activeChannels.delete(id);
    throw error;
  }
}
