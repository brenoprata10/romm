import { invoke } from "@tauri-apps/api/core";

export type RetroarchSetupFailure = { kind: "core-missing"; core: string };

const CORES_BY_PLATFORM: Record<string, string[]> = {
  snes: ["snes9x", "bsnes", "bsneshdbeta"],
  gba: ["mgba"],
  n64: ["paralleln64", "mupen64plusnext"],
  dc: ["flycast"],
  dreamcast: ["flycast"],
  ngc: ["dolphin"],
  gc: ["dolphin"],
  nds: ["melonds", "melondsds"],
  "3ds": ["citra"],
  psp: ["ppsspp"],
  ps: ["pcsx"],
  psx: ["pcsx"],
  megadrive: ["genesisplusgx", "genesisplusgxwide"],
  genesis: ["genesisplusgx", "genesisplusgxwide"],
};

function coreForPlatform(platformSlug: string): string | undefined {
  const slug = platformSlug.toLowerCase();
  return Object.hasOwn(CORES_BY_PLATFORM, slug)
    ? CORES_BY_PLATFORM[slug]?.[0]
    : undefined;
}

export function canPlayWithRetroArch(platformSlug: string): boolean {
  return coreForPlatform(platformSlug) !== undefined;
}

export function getRetroarchSetupFailure(
  error: unknown,
): RetroarchSetupFailure | null {
  const payload = parseErrorPayload(error);
  if (!payload) return null;

  if (payload.kind !== "retroarchCoreMissing") return null;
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

function parseErrorPayload(error: unknown): Record<string, unknown> | null {
  if (typeof error === "object" && error !== null) {
    const payload = error as { message?: unknown };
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

export async function playDownloadedRom(rom: {
  id: number;
  fs_name: string;
  platform_fs_slug: string;
  platform_slug: string;
}): Promise<void> {
  const core = coreForPlatform(rom.platform_slug);
  if (!core) {
    throw new Error(
      `No RetroArch core is configured for ${rom.platform_slug}.`,
    );
  }

  await invoke<void>("command_play_retroarch_game", {
    runner: null,
    core,
    romPath: `/${rom.platform_fs_slug}/${rom.fs_name}`,
    romId: rom.id,
    platformPath: rom.platform_fs_slug,
  });
}
