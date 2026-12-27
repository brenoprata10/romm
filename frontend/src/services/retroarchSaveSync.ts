import { isAxiosError } from "axios";
import type {
  SaveSchema,
  SyncOperationSchema,
  SyncPlaySessionEntry,
} from "@/__generated__";
import { invoke } from "@tauri-apps/api/core";
import api from "@/services/api";
import romApi from "@/services/api/rom";
import saveApi, { AUTOSAVE_SLOT } from "@/services/api/save";
import syncApi from "@/services/api/sync";
import userApi from "@/services/api/user";
import { getApiRequestPath } from "@/services/desktopServer";
import { isSlotConflict, uploadArchivedSave } from "@/services/pending-asset";
import snapshotApi from "@/islands/snapshots/api";
import { retroarchDeviceId } from "@/services/retroarchDevice";
import { saveContentHash } from "@/utils/saveSync/hash";

interface RetroarchSave<TBytes extends Uint8Array | number[]> {
  fileName: string;
  bytes: TBytes;
  updatedAt: string;
  screenshotBytes: TBytes | null;
}

export type LocalRetroarchSave = RetroarchSave<Uint8Array>;
type NativeLocalRetroarchSave = RetroarchSave<number[]>;

export interface RetroarchRom {
  id: number;
  fs_name_no_ext: string;
}

export interface RetroarchChannelSave {
  id: number;
  fileName: string;
  downloadPath: string;
  contentHash: string | null;
  snapshotCreatedAt: string;
}

function saveConflictError(): Error & { kind: string } {
  return Object.assign(new Error("The save channel changed during sync."), {
    kind: "retroarchSaveConflict",
  });
}

function saveSyncError(error: unknown): Error & { kind: string } {
  const detail = error instanceof Error ? error.message : String(error);
  return Object.assign(new Error(detail), {
    kind: "retroarchSaveUploadFailed",
  });
}

function localSaveOf(
  save: NativeLocalRetroarchSave | null,
): LocalRetroarchSave | null {
  if (!save) return null;
  return {
    fileName: save.fileName,
    bytes: new Uint8Array(save.bytes),
    updatedAt: save.updatedAt,
    screenshotBytes: save.screenshotBytes
      ? new Uint8Array(save.screenshotBytes)
      : null,
  };
}

function clientState(
  romId: number,
  emulator: string,
  save: LocalRetroarchSave,
) {
  return {
    rom_id: romId,
    file_name: save.fileName,
    slot: AUTOSAVE_SLOT,
    emulator,
    content_hash: saveContentHash(save.bytes),
    updated_at: save.updatedAt,
    file_size_bytes: save.bytes.byteLength,
  };
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "srm" : fileName.slice(dot + 1).toLowerCase();
}

async function readLocalSave(
  romId: number,
): Promise<LocalRetroarchSave | null> {
  try {
    const file = await invoke<NativeLocalRetroarchSave | null>(
      "command_read_local_save_file",
      { romId },
    );
    return localSaveOf(file ?? null);
  } catch (error) {
    throw saveSyncError(error);
  }
}

async function writeLocalSave(
  romId: number,
  fileName: string,
  bytes: Uint8Array,
): Promise<LocalRetroarchSave> {
  try {
    await invoke<void>("command_write_local_save_file", {
      romId,
      extension: extensionOf(fileName),
      bytes: Array.from(bytes),
    });
    const saved = await readLocalSave(romId);
    if (!saved) throw new Error("RomM save was downloaded but not written.");
    return saved;
  } catch (error) {
    throw saveSyncError(error);
  }
}

function sameBytes(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

async function uploadLocalSave({
  rom,
  emulator,
  deviceId,
  sessionId,
  save,
  overwrite,
}: {
  rom: RetroarchRom;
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
  throw saveSyncError(result?.reason ?? new Error("Save upload failed."));
}

/**
 * Device-sync saves can be channel-linked without appearing in snapshot history.
 * Promote unrepresented saves while parenting them to the current snapshot.
 */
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

async function downloadSave({
  romId,
  deviceId,
  sessionId,
  emulator,
  operation,
}: {
  romId: number;
  deviceId: string;
  sessionId: number;
  emulator: string;
  operation: SyncOperationSchema;
}): Promise<LocalRetroarchSave> {
  if (operation.save_id == null || !operation.slot) {
    throw saveSyncError(
      new Error("RomM did not identify the save to download."),
    );
  }
  try {
    const { data } = await syncApi.downloadSave({
      saveId: operation.save_id,
      deviceId,
      sessionId,
      optimistic: false,
    });
    const bytes = new Uint8Array(data);
    const downloaded = await writeLocalSave(romId, operation.file_name, bytes);
    await syncApi.confirmDownloaded({
      saveId: operation.save_id,
      deviceId,
      contentHash: saveContentHash(bytes),
    });
    const { data: rom } = await romApi.getRom({ romId });
    const downloadedSave = (rom.user_saves ?? []).find(
      (save) => save.id === operation.save_id,
    );
    if (downloadedSave) {
      await ensureLegacySaveIsCurrent(
        romId,
        emulator,
        deviceId,
        downloadedSave,
      );
    }
    return downloaded;
  } catch (error) {
    throw saveSyncError(error);
  }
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

/** Restore a newer channel save before negotiating the device's autosave slot. */
async function restoreChannelSave({
  rom,
  emulator,
  deviceId,
  channelSave,
  local,
}: {
  rom: RetroarchRom;
  emulator: string;
  deviceId: string;
  channelSave: RetroarchChannelSave | null;
  local: LocalRetroarchSave | null;
}): Promise<LocalRetroarchSave | null> {
  if (!channelSave || !channelSaveIsNewer(channelSave, local)) return local;

  try {
    if (local) await archiveLocalSave(rom, emulator, deviceId, local);
    const { data } = await api.get<ArrayBuffer>(
      getApiRequestPath(channelSave.downloadPath),
      {
        params: { device_id: deviceId },
        responseType: "arraybuffer",
      },
    );
    const bytes = new Uint8Array(data);
    const downloaded = await writeLocalSave(rom.id, channelSave.fileName, bytes);
    await syncApi.confirmDownloaded({
      saveId: channelSave.id,
      deviceId,
      contentHash: saveContentHash(bytes),
    });
    return downloaded;
  } catch (error) {
    throw saveSyncError(error);
  }
}

async function cloudConflictState(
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

function isLocalSaveNewer(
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

async function preserveCloudConflict({
  rom,
  emulator,
  deviceId,
  sessionId,
  operation,
  cloudSave,
  cloudUpdatedAt,
}: {
  rom: RetroarchRom;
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
    throw saveSyncError(
      result?.reason ?? new Error("Could not preserve the cloud save."),
    );
  }
}

async function archiveLocalSave(
  rom: RetroarchRom,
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
    throw saveSyncError(
      result?.reason ?? new Error("Could not preserve the save."),
    );
  }
}

interface SyncSession {
  rom: RetroarchRom;
  userId: number;
  emulator: string;
  deviceId: string;
  sessionId: number;
}

interface SyncProgress {
  completed: number;
  failed: number;
}

async function registerSyncDevice(
  userId: number,
  options?: { force?: boolean },
): Promise<string> {
  try {
    return await retroarchDeviceId(userId, options);
  } catch (error) {
    throw saveSyncError(error);
  }
}

/** Negotiates the current save and re-registers once if RomM lost the device. */
async function negotiateDeviceSync(
  initialDeviceId: string,
  rom: RetroarchRom,
  userId: number,
  emulator: string,
  local: LocalRetroarchSave | null,
): Promise<{
  deviceId: string;
  sessionId: number;
  operations: SyncOperationSchema[];
}> {
  let deviceId = initialDeviceId;

  const negotiate = () =>
    syncApi.negotiate({
      deviceId,
      romIds: [rom.id],
      saves: local ? [clientState(rom.id, emulator, local)] : [],
      restoreUnlisted: true,
      emulators: [emulator],
      cores: [emulator],
    });

  let response;
  try {
    response = await negotiate();
  } catch (error) {
    if (!isAxiosError(error) || error.response?.status !== 404) {
      throw saveSyncError(error);
    }
    try {
      deviceId = await registerSyncDevice(userId, { force: true });
      response = await negotiate();
    } catch (registrationError) {
      throw saveSyncError(registrationError);
    }
  }

  return {
    deviceId,
    sessionId: response.data.session_id,
    operations: response.data.operations,
  };
}

/** A no-op can still refer to a legacy save that needs a channel snapshot. */
async function promoteNoOpSave(
  operation: SyncOperationSchema,
  session: SyncSession,
): Promise<void> {
  if (operation.save_id == null) return;
  const { data: romDetails } = await romApi.getRom({
    romId: session.rom.id,
  });
  const save = (romDetails.user_saves ?? []).find(
    (item) => item.id === operation.save_id,
  );
  if (save) {
    await ensureLegacySaveIsCurrent(
      session.rom.id,
      session.emulator,
      session.deviceId,
      save,
    );
  }
}

/** Applies one negotiated server operation and returns the save to launch. */
async function applySyncOperation(
  operation: SyncOperationSchema,
  session: SyncSession,
  local: LocalRetroarchSave | null,
): Promise<LocalRetroarchSave | null> {
  switch (operation.action) {
    case "upload":
      if (!local) throw new Error("RomM requested a save the device lacks.");
      await uploadLocalSave({
        rom: session.rom,
        emulator: session.emulator,
        deviceId: session.deviceId,
        sessionId: session.sessionId,
        save: local,
        overwrite: true,
      });
      return local;
    case "download":
      return downloadSave({
        romId: session.rom.id,
        deviceId: session.deviceId,
        sessionId: session.sessionId,
        emulator: session.emulator,
        operation,
      });
    case "conflict":
      return resolveSyncConflict(operation, session, local);
    case "delete":
      if (!local) return null;
      await archiveLocalSave(
        session.rom,
        session.emulator,
        session.deviceId,
        local,
      );
      await invoke("command_delete_local_save_file", {
        romId: session.rom.id,
        extension: extensionOf(local.fileName),
      });
      return null;
    case "no_op":
      await promoteNoOpSave(operation, session);
      return local;
  }
}

/** Keeps the losing copy on RomM and makes the newer save local/current. */
async function resolveSyncConflict(
  operation: SyncOperationSchema,
  session: SyncSession,
  local: LocalRetroarchSave | null,
): Promise<LocalRetroarchSave> {
  if (!local) {
    return downloadSave({
      romId: session.rom.id,
      deviceId: session.deviceId,
      sessionId: session.sessionId,
      emulator: session.emulator,
      operation,
    });
  }

  const cloud = await cloudConflictState(session.rom.id, operation);
  if (isLocalSaveNewer(local, cloud.updatedAt)) {
    await preserveCloudConflict({
      rom: session.rom,
      emulator: session.emulator,
      deviceId: session.deviceId,
      sessionId: session.sessionId,
      operation,
      cloudSave: cloud.save,
      cloudUpdatedAt: cloud.updatedAt,
    });
    await uploadLocalSave({
      rom: session.rom,
      emulator: session.emulator,
      deviceId: session.deviceId,
      sessionId: session.sessionId,
      save: local,
      overwrite: true,
    });
    return local;
  }

  await archiveLocalSave(
    session.rom,
    session.emulator,
    session.deviceId,
    local,
  );
  return downloadSave({
    romId: session.rom.id,
    deviceId: session.deviceId,
    sessionId: session.sessionId,
    emulator: session.emulator,
    operation,
  });
}

async function applySyncOperations(
  operations: SyncOperationSchema[],
  session: SyncSession,
  progress: SyncProgress,
  initialSave: LocalRetroarchSave | null,
): Promise<LocalRetroarchSave | null> {
  let local = initialSave;
  for (const operation of operations) {
    if (
      operation.rom_id !== session.rom.id ||
      operation.slot !== AUTOSAVE_SLOT
    ) {
      continue;
    }

    try {
      local = await applySyncOperation(operation, session, local);
      progress.completed++;
    } catch (error) {
      progress.failed++;
      throw error instanceof Error && (error as Error & { kind?: string }).kind
        ? error
        : saveSyncError(error);
    }
  }
  return local;
}

/** Re-negotiates a post-play 409 against the cloud version that caused it. */
async function reconcilePostPlayConflict(
  session: SyncSession,
  local: LocalRetroarchSave,
): Promise<void> {
  const negotiation = await negotiateDeviceSync(
    session.deviceId,
    session.rom,
    session.userId,
    session.emulator,
    local,
  );
  const retrySession: SyncSession = {
    ...session,
    deviceId: negotiation.deviceId,
    sessionId: negotiation.sessionId,
  };
  const progress: SyncProgress = { completed: 0, failed: 0 };

  try {
    await applySyncOperations(
      negotiation.operations,
      retrySession,
      progress,
      local,
    );
  } finally {
    await completeDeviceSync(retrySession.sessionId, progress, undefined);
  }
}

function playSessionEntry(
  romId: number,
  start: Date,
  end: Date,
  enabled: boolean,
): SyncPlaySessionEntry | undefined {
  const durationMs = end.getTime() - start.getTime();
  if (!enabled || durationMs < 1000) return undefined;
  return {
    rom_id: romId,
    save_slot: AUTOSAVE_SLOT,
    start_time: start.toISOString(),
    end_time: end.toISOString(),
    duration_ms: durationMs,
  };
}

function saveChangedSinceLaunch(
  before: LocalRetroarchSave | null,
  after: LocalRetroarchSave | null,
): after is LocalRetroarchSave {
  return Boolean(
    after &&
      (!before ||
        saveContentHash(after.bytes) !== saveContentHash(before.bytes) ||
        !sameBytes(after.screenshotBytes, before.screenshotBytes)),
  );
}

/** Measures the play session separately from pre-launch sync time. */
async function launchAndRecordPlay(
  session: SyncSession,
  launch: () => Promise<void>,
  recordPlaySession: boolean,
  progress: SyncProgress,
): Promise<SyncPlaySessionEntry | undefined> {
  const startedAt = new Date();
  try {
    await launch();
  } catch (error) {
    progress.failed++;
    throw error;
  }
  const playSession = playSessionEntry(
    session.rom.id,
    startedAt,
    new Date(),
    recordPlaySession,
  );
  return playSession;
}

async function syncRetroAchievementsAfterPlay(userId: number): Promise<void> {
  await userApi
    .refreshRetroAchievements({ id: userId, incremental: true })
    .catch((error: unknown) => {
      console.error(
        "[RetroArch RetroAchievements sync] Could not refresh progression",
        error,
      );
    });
}

/** Uploads only progress changed during play, preserving a raced local version. */
async function syncSaveAfterPlay(
  session: SyncSession,
  atLaunch: LocalRetroarchSave | null,
  progress: SyncProgress,
): Promise<LocalRetroarchSave | null> {
  try {
    const after = await readLocalSave(session.rom.id);
    if (!saveChangedSinceLaunch(atLaunch, after)) return null;

    try {
      await uploadLocalSave({
        rom: session.rom,
        emulator: session.emulator,
        deviceId: session.deviceId,
        sessionId: session.sessionId,
        save: after,
        overwrite: false,
      });
      progress.completed++;
      return null;
    } catch (error) {
      if (!isConflictError(error)) throw error;
      progress.failed++;
      return after;
    }
  } catch (error) {
    if ((error as Error & { kind?: string }).kind) throw error;
    throw saveSyncError(error);
  }
}

/** Closes the server session even when operation handling or launch fails. */
async function completeDeviceSync(
  sessionId: number,
  progress: SyncProgress,
  playSession: SyncPlaySessionEntry | undefined,
): Promise<void> {
  await syncApi
    .completeSession(sessionId, {
      operations_completed: progress.completed,
      operations_failed: progress.failed,
      ...(playSession ? { play_sessions: [playSession] } : {}),
    })
    .catch((error: unknown) => {
      console.error(
        "[RetroArch save sync] Could not complete the session",
        error,
      );
    });
}

/**
 * Syncs RetroArch's local autosave through one RomM device-sync session. The
 * session spans pre-launch reconciliation and the save written when play ends.
 */
export async function syncRetroarchSaveAndPlay({
  rom,
  userId,
  recordPlaySession = false,
  emulator,
  channelSave = null,
  launch,
}: {
  rom: RetroarchRom;
  userId: number;
  recordPlaySession?: boolean;
  emulator: string;
  channelSave?: RetroarchChannelSave | null;
  launch: () => Promise<void>;
}): Promise<void> {
  const deviceId = await registerSyncDevice(userId);
  let local = await restoreChannelSave({
    rom,
    emulator,
    deviceId,
    channelSave,
    local: await readLocalSave(rom.id),
  });

  const negotiation = await negotiateDeviceSync(
    deviceId,
    rom,
    userId,
    emulator,
    local,
  );
  const session: SyncSession = {
    rom,
    userId,
    emulator,
    deviceId: negotiation.deviceId,
    sessionId: negotiation.sessionId,
  };
  const progress: SyncProgress = { completed: 0, failed: 0 };
  let playSession: SyncPlaySessionEntry | undefined;
  let sessionCompleted = false;

  try {
    local = await applySyncOperations(
      negotiation.operations,
      session,
      progress,
      local,
    );
    playSession = await launchAndRecordPlay(
      session,
      launch,
      recordPlaySession,
      progress,
    );
    await syncRetroAchievementsAfterPlay(session.userId);
    const racedSave = await syncSaveAfterPlay(session, local, progress);
    if (racedSave) {
      // The next negotiation must not overlap the session that saw the 409.
      await completeDeviceSync(session.sessionId, progress, playSession);
      sessionCompleted = true;
      try {
        await reconcilePostPlayConflict(session, racedSave);
      } catch (error) {
        await archiveLocalSave(rom, emulator, session.deviceId, racedSave);
        throw error;
      }
    }
  } finally {
    if (!sessionCompleted) {
      await completeDeviceSync(session.sessionId, progress, playSession);
    }
  }
}

function isConflictError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "kind" in error &&
    error.kind === "retroarchSaveConflict"
  );
}
