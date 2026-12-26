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

export interface NativeDownloadedRomFile {
  platformSlug: string;
  fileName: string;
  isDirectory: boolean;
  installedAtMs: number | null;
}

const activeChannels = new Map<string, Channel<NativeDownloadEvent>>();

export async function isNativeRomDownloaded(
  fileName: string,
  platformSlug: string,
  isMultiFile = false,
): Promise<boolean> {
  return invoke<boolean>("command_is_file_downloaded", {
    fileName,
    platformSlug,
    isMultiFile,
  });
}

export async function listNativeDownloadedRoms(
  scanId: string,
): Promise<NativeDownloadedRomFile[] | null> {
  return invoke<NativeDownloadedRomFile[] | null>(
    "command_list_downloaded_roms",
    { scanId },
  );
}

export async function cancelNativeDownloadedRomScan(
  scanId: string,
): Promise<void> {
  await invoke<void>("command_cancel_downloaded_rom_scan", { scanId });
}

export async function deleteNativeRom(
  fileName: string,
  platformSlug: string,
  isMultiFile = false,
): Promise<void> {
  await invoke<void>("command_delete_downloaded_rom", {
    fileName,
    platformSlug,
    isMultiFile,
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
