import { invoke } from "@tauri-apps/api/core";
import { syncRetroarchSaveAndPlay } from "@/services/retroarchSaveSync";
import romApi from "@/services/api/rom";
import { AUTOSAVE_SLOT } from "@/services/api/save";

export type RetroarchSetupFailure = { kind: "core-missing"; core: string };

const CORES_BY_PLATFORM: Record<string, string[]> = {
  snes: ["snes9x", "bsnes", "bsnes_hd_beta"],
  gba: ["mgba"],
  n64: ["parallel_n64", "mupen64plus_next"],
  dc: ["flycast"],
  dreamcast: ["flycast"],
  ngc: ["dolphin"],
  gc: ["dolphin"],
  nds: ["melonds", "melondsds"],
  "3ds": ["citra"],
  psp: ["ppsspp"],
  ps: ["pcsx_rearmed"],
  psx: ["pcsx_rearmed"],
  megadrive: ["genesis_plus_gx", "genesis_plus_gx_wide"],
  genesis: ["genesis_plus_gx", "genesis_plus_gx_wide"],
};

async function cloudAutosaveCore(romId: number): Promise<string | null> {
  try {
    const { data: rom } = await romApi.getRom({ romId });
    const autosave = (rom.user_saves ?? []).find(
      (save) => save.slot === AUTOSAVE_SLOT,
    );
    const channel =
      rom.user_channels?.find(
        (candidate) => candidate.id === autosave?.channel_id,
      ) ??
      rom.user_channels?.find(
        (candidate) =>
          candidate.is_own && candidate.label.toLowerCase() === "default",
      );
    return (
      channel?.current?.save?.core ??
      channel?.current?.emulator ??
      autosave?.emulator ??
      null
    );
  } catch {
    return null;
  }
}

function coreForPlatform(
  platformSlug: string,
  preferredCore?: string | null,
): string | undefined {
  const cores = CORES_BY_PLATFORM[platformSlug.toLowerCase()];
  if (!cores) return undefined;
  const preferred = preferredCore?.toLowerCase();
  return cores.find((core) => core.toLowerCase() === preferred) ?? cores[0];
}

export function canPlayWithRetroArch(platformSlug: string): boolean {
  return coreForPlatform(platformSlug) !== undefined;
}

function parseErrorPayload(error: unknown): Record<string, unknown> | null {
  if (typeof error === "object" && error !== null) {
    const payload = error as { kind?: unknown; message?: unknown };
    if (typeof payload.kind === "string")
      return payload as Record<string, unknown>;
    if (typeof payload.message === "string") {
      try {
        const parsed: unknown = JSON.parse(payload.message);
        if (typeof parsed === "object" && parsed !== null) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return error as Record<string, unknown>;
      }
    }
    if (typeof payload.message === "object" && payload.message !== null) {
      return payload.message as Record<string, unknown>;
    }
    return error as Record<string, unknown>;
  }

  if (typeof error !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(error);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function getRetroarchSetupFailure(
  error: unknown,
): RetroarchSetupFailure | null {
  const payload = parseErrorPayload(error);
  if (payload?.kind !== "retroarchCoreMissing") return null;
  const message = payload.message;
  const core =
    typeof message === "object" && message !== null && "core" in message
      ? message.core
      : undefined;
  return {
    kind: "core-missing",
    core: typeof core === "string" ? core : "RetroArch",
  };
}

export function isRetroarchSaveConflict(error: unknown): boolean {
  return parseErrorPayload(error)?.kind === "retroarchSaveConflict";
}

export function isRetroarchSaveUploadFailure(error: unknown): boolean {
  return parseErrorPayload(error)?.kind === "retroarchSaveUploadFailed";
}

export async function playDownloadedRom(
  rom: {
    id: number;
    fs_name: string;
    fs_name_no_ext: string;
    platform_fs_slug: string;
    platform_slug: string;
  },
  userId: number | null,
  recordPlaySession: boolean,
): Promise<void> {
  const availableCores = CORES_BY_PLATFORM[rom.platform_slug.toLowerCase()];
  const core = availableCores
    ? coreForPlatform(rom.platform_slug, await cloudAutosaveCore(rom.id))
    : undefined;
  if (!core) {
    throw new Error(
      `No RetroArch core is configured for ${rom.platform_slug}.`,
    );
  }
  if (userId == null) {
    throw Object.assign(new Error("No RomM account is signed in."), {
      kind: "retroarchSaveUploadFailed",
    });
  }

  return syncRetroarchSaveAndPlay({
    rom,
    userId,
    recordPlaySession,
    emulator: core,
    launch: () =>
      invoke<void>("command_play_retroarch_game", {
        runner: null,
        core,
        romPath: `/${rom.platform_fs_slug}/${rom.fs_name}`,
        romId: rom.id,
        platformPath: rom.platform_fs_slug,
      }),
  });
}
