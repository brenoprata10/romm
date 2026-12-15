import { invoke } from "@tauri-apps/api/core";

const CORES_BY_PLATFORM: Record<string, string[]> = {
  snes: ["snes9x", "bsnes", "bsneshdbeta"],
  gba: ["mgba"],
  n64: ["paralleln64", "mupen64plusnext"],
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

export async function playDownloadedRom(rom: {
  id: number;
  fs_name: string;
  platform_fs_slug: string;
  platform_slug: string;
}): Promise<void> {
  const core = coreForPlatform(rom.platform_slug);
  if (!core) {
    throw new Error(`No RetroArch core is configured for ${rom.platform_slug}.`);
  }

  await invoke<void>("command_play_retroarch_game", {
    runner: null,
    core,
    romPath: `/${rom.platform_fs_slug}/${rom.fs_name}`,
    romId: rom.id,
    platformPath: rom.platform_fs_slug,
  });
}
