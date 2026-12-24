import romApi from "@/services/api/rom";
import type { NativeDownloadedRomFile } from "@/services/tauriDownloads";
import type { Platform } from "@/stores/platforms";
import type { SimpleRom } from "@/stores/roms";

export interface InstalledRomEntry {
  rom: SimpleRom;
  installedAtMs: number | null;
}

const CATALOG_PAGE_SIZE = 200;

export function getInstalledRomQuery(
  files: NativeDownloadedRomFile[],
  platforms: Platform[],
): { platformIds: number[]; signature: string } {
  const platformIdsBySlug = new Map(
    platforms.map((platform) => [platform.fs_slug, platform.id]),
  );
  const platformIds = [
    ...new Set(
      files
        .map((file) => platformIdsBySlug.get(file.platformSlug))
        .filter((id): id is number => id !== undefined),
    ),
  ];
  const sortedFiles = files
    .map((file) => [file.platformSlug, file.fileName, file.installedAtMs])
    .sort(([leftPlatform, leftFile], [rightPlatform, rightFile]) =>
      `${leftPlatform}/${leftFile}`.localeCompare(
        `${rightPlatform}/${rightFile}`,
      ),
    );

  return {
    platformIds,
    signature: JSON.stringify({
      files: sortedFiles,
      platformIds: [...platformIds].sort((left, right) => left - right),
    }),
  };
}

export async function resolveInstalledRomFiles(
  files: NativeDownloadedRomFile[],
  platformIds: number[],
  signal: AbortSignal,
): Promise<InstalledRomEntry[]> {
  const catalog: SimpleRom[] = [];
  let offset = 0;
  let hasMorePages = true;

  while (hasMorePages) {
    const { data } = await romApi.getRoms({
      platformIds,
      limit: CATALOG_PAGE_SIZE,
      offset,
      withTotal: false,
      withCharIndex: false,
      withRomIdIndex: false,
      signal,
    });
    catalog.push(...data.items);
    hasMorePages = data.items.length === data.limit;
    offset += data.limit;
  }

  const romsByPath = new Map(
    catalog.map((rom) => [`${rom.platform_fs_slug}/${rom.fs_name}`, rom]),
  );
  return files.flatMap((file) => {
    const rom = romsByPath.get(`${file.platformSlug}/${file.fileName}`);
    return rom ? [{ rom, installedAtMs: file.installedAtMs }] : [];
  });
}
