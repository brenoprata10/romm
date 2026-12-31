import { invoke } from "@tauri-apps/api/core";
import type { LocalRetroarchSave, SaveSyncRom } from "@/services/saveSync";

interface NativeLocalSave {
  fileName: string;
  bytes: number[];
  updatedAt: string;
  screenshotBytes: number[] | null;
}

interface LocalSaveWrite {
  fileName: string;
  bytes: Uint8Array;
}

interface LocalSaveSyncStrategy {
  write(romId: number, save: LocalSaveWrite): Promise<void>;
  delete(romId: number, save: LocalRetroarchSave): Promise<void>;
}

const srmSaveSync: LocalSaveSyncStrategy = {
  async write(romId, { bytes }) {
    await invoke<void>("command_write_local_save_file", {
      romId,
      bytes: Array.from(bytes),
    });
  },
  async delete(romId) {
    await invoke("command_delete_local_save_file", {
      romId,
    });
  },
};

const gamecubeSaveSync: LocalSaveSyncStrategy = {
  async write(romId, { fileName, bytes }) {
    await invoke<void>("command_write_local_save_file", {
      romId,
      fileName,
      bytes: Array.from(bytes),
    });
  },
  async delete(romId, save) {
    await invoke("command_delete_local_save_file", {
      romId,
      fileName: save.fileName,
    });
  },
};

const wiiSaveSync: LocalSaveSyncStrategy = {
  async write(romId, { bytes }) {
    await invoke<void>("command_write_local_save_file", {
      romId,
      bytes: Array.from(bytes),
    });
  },
  async delete(romId) {
    await invoke("command_delete_local_save_file", {
      romId,
    });
  },
};

const SAVE_SYNC_BY_PLATFORM: Record<string, LocalSaveSyncStrategy> = {
  gc: gamecubeSaveSync,
  ngc: gamecubeSaveSync,
  wii: wiiSaveSync,
};

function localSaveSyncFor(rom: SaveSyncRom): LocalSaveSyncStrategy {
  return SAVE_SYNC_BY_PLATFORM[rom.platform_slug.toLowerCase()] ?? srmSaveSync;
}

function isNotFoundError(error: unknown): boolean {
  let payload = error;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload) as unknown;
    } catch {
      return false;
    }
  }
  if (typeof payload !== "object" || payload === null) return false;

  const record = payload as { kind?: unknown; message?: unknown };
  if (record.kind === "notFound") return true;
  if (typeof record.message === "string") {
    try {
      const parsed = JSON.parse(record.message) as { kind?: unknown };
      return parsed.kind === "notFound";
    } catch {
      return false;
    }
  }
  return false;
}

function localSaveOf(save: NativeLocalSave): LocalRetroarchSave {
  return {
    fileName: save.fileName,
    bytes: new Uint8Array(save.bytes),
    updatedAt: save.updatedAt,
    screenshotBytes: save.screenshotBytes
      ? new Uint8Array(save.screenshotBytes)
      : null,
  };
}

export async function readLocalSave(
  rom: SaveSyncRom,
): Promise<LocalRetroarchSave | null> {
  try {
    const file = await invoke<NativeLocalSave>("command_read_local_save_file", {
      romId: rom.id,
    });
    return localSaveOf(file);
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

export async function writeLocalSave(
  rom: SaveSyncRom,
  fileName: string,
  bytes: Uint8Array,
): Promise<LocalRetroarchSave> {
  await localSaveSyncFor(rom).write(rom.id, { fileName, bytes });
  const saved = await readLocalSave(rom);
  if (!saved) throw new Error("RomM save was downloaded but not written.");
  return saved;
}

export async function deleteLocalSave(
  rom: SaveSyncRom,
  save: LocalRetroarchSave,
): Promise<void> {
  await localSaveSyncFor(rom).delete(rom.id, save);
}
