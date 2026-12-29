import { isAxiosError } from "axios";
import type { SaveSchema, SyncOperationSchema } from "@/__generated__";
import api from "@/services/api";
import romApi from "@/services/api/rom";
import saveApi, { AUTOSAVE_SLOT } from "@/services/api/save";
import syncApi from "@/services/api/sync";
import { getApiRequestPath } from "@/services/desktopServer";
import { isSlotConflict, uploadArchivedSave } from "@/services/pending-asset";
import snapshotApi from "@/islands/snapshots/api";
import type {
  LocalRetroarchSave,
  RetroarchChannelSave,
  SaveSyncRom,
} from "@/services/saveSync";
import {
  readLocalSave,
  writeLocalSave,
} from "@/services/localSaveService";
import { saveContentHash } from "@/utils/saveSync/hash";

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "srm" : fileName.slice(dot + 1).toLowerCase();
}

function saveConflictError(): Error & { kind: string } {
  return Object.assign(new Error("The save channel changed during sync."), {
    kind: "retroarchSaveConflict",
  });
}

export async function uploadLocalSave({
  rom,
  emulator,
  deviceId,
  sessionId,
  save,
  overwrite,
}: {
  rom: SaveSyncRom;
  emulator: string;
  deviceId: string;
  sessionId: number;
  save: LocalRetroarchSave;
  overwrite: boolean;
}): Promise<SaveSchema> {
  const screenshotFile = save.screenshotBytes?.byteLength
    ? new File(
        [save.screenshotBytes as BlobPart],
        `${rom.fs_name_no_ext.trim()}.png`,
        { type: "image/png" },
      )
    : undefined;
  const [result] = await saveApi.uploadSaves({
    rom: { id: rom.id },
    emulator,
    deviceId,
    slot: AUTOSAVE_SLOT,
    contentHash: saveContentHash(save.bytes),
    sessionId,
    overwrite,
    autocleanup: true,
    savesToUpload: [
      {
        saveFile: new File([save.bytes as BlobPart], save.fileName, {
          type: "application/octet-stream",
        }),
        screenshotFile,
      },
    ],
  });
  if (result?.status === "fulfilled") {
    await ensureLegacySaveIsCurrent(rom.id, emulator, deviceId, result.value);
    return result.value;
  }
  if (isSlotConflict(result)) throw saveConflictError();
  throw result?.reason ?? new Error("Save upload failed.");
}

/** Promote device-sync saves that are not yet represented in snapshot history. */
async function ensureLegacySaveIsCurrent(
  romId: number,
  emulator: string,
  deviceId: string,
  save: SaveSchema,
): Promise<boolean> {
  if (!save.channel_id) return false;
  const { data: rom } = await romApi.getRom({ romId });
  const snapshotSaveIds = rom.snapshot_save_ids ?? [];
  const channels = rom.user_channels ?? [];
  if (snapshotSaveIds.includes(save.id)) return true;
  const channel = channels.find(
    (candidate) => candidate.id === save.channel_id && candidate.is_own,
  );
  if (!channel?.rom_file_id) return false;

  const manifest = {
    rom_file_id: channel.rom_file_id,
    channel_id: channel.id,
    label: channel.label,
    expected_current_id: channel.current_snapshot_id,
    ...(channel.current_snapshot_id != null
      ? { parent_snapshot_id: channel.current_snapshot_id }
      : {}),
    ...(channel.current?.is_hardcore ? { is_hardcore: true } : {}),
    emulator,
    core: emulator,
    save: { copy_of: save.id },
  };
  try {
    await snapshotApi.pushSnapshot({ manifest, deviceId });
  } catch (error) {
    if (
      isAxiosError(error) &&
      error.response?.status === 409 &&
      (error.response.data as { branch?: unknown } | null)?.branch
    ) {
      return true;
    }
    throw error;
  }
  return true;
}

export async function promoteNoOpSave({
  romId,
  operation,
  emulator,
  deviceId,
}: {
  romId: number;
  operation: SyncOperationSchema;
  emulator: string;
  deviceId: string;
}): Promise<void> {
  if (operation.save_id == null) return;
  const { data: rom } = await romApi.getRom({ romId });
  const save = (rom.user_saves ?? []).find(
    (item) => item.id === operation.save_id,
  );
  if (save) {
    await ensureLegacySaveIsCurrent(romId, emulator, deviceId, save);
  }
}

export async function downloadSave({
  rom,
  deviceId,
  sessionId,
  emulator,
  operation,
}: {
  rom: SaveSyncRom;
  deviceId: string;
  sessionId: number;
  emulator: string;
  operation: SyncOperationSchema;
}): Promise<LocalRetroarchSave> {
  if (operation.save_id == null || !operation.slot) {
    throw new Error("RomM did not identify the save to download.");
  }
  const { data } = await syncApi.downloadSave({
    saveId: operation.save_id,
    deviceId,
    sessionId,
    optimistic: false,
  });
  const bytes = new Uint8Array(data);
  const downloaded = await writeLocalSave(rom, operation.file_name, bytes);
  await syncApi.confirmDownloaded({
    saveId: operation.save_id,
    deviceId,
    contentHash: saveContentHash(bytes),
  });
  const { data: romDetails } = await romApi.getRom({ romId: rom.id });
  const downloadedSave = (romDetails.user_saves ?? []).find(
    (save) => save.id === operation.save_id,
  );
  if (downloadedSave) {
    await ensureLegacySaveIsCurrent(
      rom.id,
      emulator,
      deviceId,
      downloadedSave,
    );
  }
  return downloaded;
}

function channelSaveIsNewer(
  channelSave: RetroarchChannelSave,
  local: LocalRetroarchSave | null,
): boolean {
  if (!local) return true;
  if (
    channelSave.contentHash &&
    saveContentHash(local.bytes) === channelSave.contentHash
  ) {
    return false;
  }

  const localTime = Date.parse(local.updatedAt);
  const channelTime = Date.parse(channelSave.snapshotCreatedAt);
  return (
    Number.isFinite(localTime) &&
    Number.isFinite(channelTime) &&
    channelTime > localTime
  );
}

export async function restoreChannelSave({
  rom,
  emulator,
  deviceId,
  channelSave,
  local,
}: {
  rom: SaveSyncRom;
  emulator: string;
  deviceId: string;
  channelSave: RetroarchChannelSave | null;
  local: LocalRetroarchSave | null;
}): Promise<LocalRetroarchSave | null> {
  if (!channelSave || !channelSaveIsNewer(channelSave, local)) return local;

  if (local) await archiveLocalSave(rom, emulator, deviceId, local);
  const { data } = await api.get<ArrayBuffer>(
    getApiRequestPath(channelSave.downloadPath),
    {
      params: { device_id: deviceId },
      responseType: "arraybuffer",
    },
  );
  const bytes = new Uint8Array(data);
  const downloaded = await writeLocalSave(rom, channelSave.fileName, bytes);
  await syncApi.confirmDownloaded({
    saveId: channelSave.id,
    deviceId,
    contentHash: saveContentHash(bytes),
  });
  return downloaded;
}

export async function cloudConflictState(
  romId: number,
  operation: SyncOperationSchema,
): Promise<{ save: SaveSchema | null; updatedAt: string | null }> {
  try {
    const { data } = await romApi.getRom({ romId });
    const save =
      (data.user_saves ?? []).find((item) => item.id === operation.save_id) ??
      null;
    return {
      save,
      updatedAt: save?.updated_at ?? operation.server_updated_at ?? null,
    };
  } catch (error) {
    console.error(
      "[RetroArch save sync] Could not read cloud save details",
      error,
    );
    return {
      save: null,
      updatedAt: operation.server_updated_at ?? null,
    };
  }
}

export function isLocalSaveNewer(
  local: LocalRetroarchSave,
  cloudUpdatedAt: string | null,
): boolean {
  if (!cloudUpdatedAt) return false;
  const localTime = Date.parse(local.updatedAt);
  const cloudTime = Date.parse(cloudUpdatedAt);
  return (
    Number.isFinite(localTime) &&
    Number.isFinite(cloudTime) &&
    localTime > cloudTime
  );
}

export async function preserveCloudConflict({
  rom,
  emulator,
  deviceId,
  sessionId,
  operation,
  cloudSave,
  cloudUpdatedAt,
}: {
  rom: SaveSyncRom;
  emulator: string;
  deviceId: string;
  sessionId: number;
  operation: SyncOperationSchema;
  cloudSave: SaveSchema | null;
  cloudUpdatedAt: string | null;
}): Promise<void> {
  if (operation.save_id == null) return;
  if (
    cloudSave?.channel_id &&
    (await ensureLegacySaveIsCurrent(rom.id, emulator, deviceId, cloudSave))
  ) {
    return;
  }

  const { data } = await syncApi.downloadSave({
    saveId: operation.save_id,
    deviceId,
    sessionId,
    optimistic: false,
  });
  const result = await uploadArchivedSave({
    rom,
    emulator,
    deviceId,
    capturedAt:
      cloudUpdatedAt && Number.isFinite(Date.parse(cloudUpdatedAt))
        ? new Date(cloudUpdatedAt)
        : new Date(),
    bytes: new Uint8Array(data),
    extension: `.${extensionOf(operation.file_name)}`,
  });
  if (result?.status !== "fulfilled") {
    throw result?.reason ?? new Error("Could not preserve the cloud save.");
  }
}

export async function archiveLocalSave(
  rom: SaveSyncRom,
  emulator: string,
  deviceId: string,
  save: LocalRetroarchSave,
): Promise<void> {
  const result = await uploadArchivedSave({
    rom,
    emulator,
    deviceId,
    capturedAt: new Date(save.updatedAt),
    bytes: save.bytes,
    extension: `.${extensionOf(save.fileName)}`,
    screenshotBytes: save.screenshotBytes?.slice().buffer as
      | ArrayBuffer
      | undefined,
  });
  if (result?.status !== "fulfilled") {
    throw result?.reason ?? new Error("Could not preserve the save.");
  }
}
