import { isAxiosError } from "axios";
import type {
  SyncOperationSchema,
  SyncPlaySessionEntry,
} from "@/__generated__";
import { AUTOSAVE_SLOT } from "@/services/api/save";
import syncApi from "@/services/api/sync";
import userApi from "@/services/api/user";
import { retroarchDeviceId } from "@/services/retroarchDevice";
import {
  archiveLocalSave,
  cloudConflictState,
  downloadSave,
  isLocalSaveNewer,
  preserveCloudConflict,
  promoteNoOpSave,
  restoreChannelSave,
  uploadLocalSave,
} from "@/services/cloudSaveService";
import { deleteLocalSave, readLocalSave } from "@/services/localSaveService";
import { saveContentHash } from "@/utils/saveSync/hash";

interface RetroarchSave<TBytes extends Uint8Array | number[]> {
  fileName: string;
  bytes: TBytes;
  updatedAt: string;
  screenshotBytes: TBytes | null;
}

export type LocalRetroarchSave = RetroarchSave<Uint8Array>;

export interface SaveSyncRom {
  id: number;
  fs_name_no_ext: string;
  platform_slug: string;
}

export interface RetroarchChannelSave {
  id: number;
  fileName: string;
  downloadPath: string;
  contentHash: string | null;
  snapshotCreatedAt: string;
}

function saveSyncError(error: unknown): Error & { kind: string } {
  const detail = error instanceof Error ? error.message : String(error);
  return Object.assign(new Error(detail), {
    kind: "retroarchSaveUploadFailed",
  });
}

async function readLocalSaveSafely(
  rom: SaveSyncRom,
): Promise<LocalRetroarchSave | null> {
  try {
    return await readLocalSave(rom);
  } catch (error) {
    throw saveSyncError(error);
  }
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

function sameBytes(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

interface SyncSession {
  rom: SaveSyncRom;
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
  rom: SaveSyncRom,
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
        rom: session.rom,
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
      await deleteLocalSave(session.rom, local);
      return null;
    case "no_op":
      await promoteNoOpSave({
        romId: session.rom.id,
        operation,
        emulator: session.emulator,
        deviceId: session.deviceId,
      });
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
      rom: session.rom,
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
    rom: session.rom,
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
    const after = await readLocalSaveSafely(session.rom);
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
export async function syncSaveAndPlay({
  rom,
  userId,
  recordPlaySession = false,
  emulator,
  channelSave = null,
  launch,
}: {
  rom: SaveSyncRom;
  userId: number;
  recordPlaySession?: boolean;
  emulator: string;
  channelSave?: RetroarchChannelSave | null;
  launch: () => Promise<void>;
}): Promise<void> {
  const deviceId = await registerSyncDevice(userId);
  let local: LocalRetroarchSave | null;
  try {
    local = await restoreChannelSave({
      rom,
      emulator,
      deviceId,
      channelSave,
      local: await readLocalSaveSafely(rom),
    });
  } catch (error) {
    throw saveSyncError(error);
  }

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
        try {
          await archiveLocalSave(rom, emulator, session.deviceId, racedSave);
        } catch (archiveError) {
          throw saveSyncError(archiveError);
        }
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
