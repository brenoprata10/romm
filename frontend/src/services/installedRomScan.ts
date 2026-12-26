import romApi from "@/services/api/rom";
import type { NativeDownloadedRomFile } from "@/services/tauriDownloads";
import type { Platform } from "@/stores/platforms";
import type { SimpleRom } from "@/stores/roms";
import { getNativeDownloadFileName } from "@/utils/downloadPath";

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
    .toSorted((left, right) =>
      `${left.platformSlug}/${left.fileName}`.localeCompare(
        `${right.platformSlug}/${right.fileName}`,
      ),
    )
    .map(({ platformSlug, fileName, isDirectory, installedAtMs }) => ({
      platformSlug,
      fileName,
      isDirectory,
      installedAtMs,
    }));

  return {
    platformIds,
    signature: JSON.stringify({
      files: sortedFiles,
      platformIds: [...platformIds].sort((left, right) => left - right),
    }),
  };
}

function findRomForDownloadedFile(
  catalog: SimpleRom[],
  file: NativeDownloadedRomFile,
): SimpleRom | undefined {
  return catalog.find(
    (rom) =>
      rom.platform_fs_slug === file.platformSlug &&
      getNativeDownloadFileName(rom) === file.fileName,
  );
}

function findRomForDownloadedDirectory(
  catalog: SimpleRom[],
  file: NativeDownloadedRomFile,
): SimpleRom | undefined {
  return catalog.find((rom) => {
    const samePlatform = rom.platform_fs_slug === file.platformSlug;
    const isMultiFileRom =
      rom.has_multiple_files || (rom.files?.length ?? 0) > 1;
    const matchesDirectoryName = rom.fs_name === file.fileName;
    const matchesDownloadName =
      getNativeDownloadFileName(rom) === file.fileName;

    return (
      samePlatform &&
      isMultiFileRom &&
      (matchesDirectoryName || matchesDownloadName)
    );
  });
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

  return files.flatMap((file) => {
    const rom = file.isDirectory
      ? findRomForDownloadedDirectory(catalog, file)
      : findRomForDownloadedFile(catalog, file);
    return rom ? [{ rom, installedAtMs: file.installedAtMs }] : [];
  });
}
