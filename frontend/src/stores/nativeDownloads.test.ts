import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  NativeDownloadEvent,
  NativeDownloadedRomFile,
} from "@/services/tauriDownloads";
import type { SimpleRom } from "@/stores/roms";
import { romFixture } from "@/utils/rom.fixtures";

const desktop = vi.hoisted(() => ({ value: true }));
const notifyRomDownloadCompleted = vi.fn();
const setDesktopDownloadProgress = vi.fn();
const isNativeRomDownloaded = vi.fn(
  (_fileName: string, _platformSlug: string, _isMultiFile: boolean) =>
    Promise.resolve(false),
);
const deleteNativeRom = vi.fn(
  (_fileName: string, _platformSlug: string, _isMultiFile: boolean) =>
    Promise.resolve(),
);
const cancelNativeRomDownload = vi.fn((_id: string) => Promise.resolve());
const startNativeRomDownload = vi.fn(
  (
    _id: string,
    _romId: number,
    _onEvent: (event: NativeDownloadEvent) => void,
  ) => Promise.resolve(),
);
const listNativeDownloadedRoms = vi.fn<
  (scanId: string) => Promise<NativeDownloadedRomFile[] | null>
>(() => Promise.resolve([]));
const cancelNativeDownloadedRomScan = vi.fn(() => Promise.resolve());
const getRoms = vi.fn();
const getRomSimple = vi.fn();
const FNV1A_32_OFFSET_BASIS = 0x811c9dc5;
const FNV1A_32_PRIME = 0x01000193;
const HEXADECIMAL_RADIX = 16;

vi.mock("@/services/desktopServer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/desktopServer")>()),
  getRommTarget: () => "https://romm.example",
  isRommateDesktop: () => desktop.value,
}));
vi.mock("@/services/desktopNotifications", () => ({
  notifyRomDownloadCompleted,
}));
vi.mock("@/services/api/rom", () => ({
  default: { getRoms, getRomSimple },
}));
vi.mock("@/services/desktopDownloadProgress", () => ({
  setDesktopDownloadProgress,
}));
vi.mock("@/services/tauriDownloads", () => ({
  cancelNativeRomDownload,
  cancelNativeDownloadedRomScan,
  deleteNativeRom,
  isNativeRomDownloaded,
  listNativeDownloadedRoms,
  startNativeRomDownload,
}));

const { useNativeDownloadsStore } = await import("@/stores/nativeDownloads");

function rom(overrides: Partial<SimpleRom> = {}): SimpleRom {
  return romFixture({
    id: 7,
    fs_name: "game.sfc",
    name: "Metroid",
    platform_fs_slug: "snes",
    fs_size_bytes: 1024,
    ...overrides,
  });
}

function getPersistedDownloadsStorageKey(serverAddress: string): string {
  let hashValue = FNV1A_32_OFFSET_BASIS;
  for (
    let characterIndex = 0;
    characterIndex < serverAddress.length;
    characterIndex += 1
  ) {
    hashValue = Math.imul(
      hashValue ^ serverAddress.charCodeAt(characterIndex),
      FNV1A_32_PRIME,
    );
  }
  const serverAddressHash = (hashValue >>> 0).toString(HEXADECIMAL_RADIX);
  return `rommate.native-downloads.v1.${serverAddressHash}`;
}

function persistJobs(jobs: Array<{ id: string; romId: number; order: number }>) {
  localStorage.setItem(
    getPersistedDownloadsStorageKey("https://romm.example"),
    JSON.stringify({ version: 1, jobs }),
  );
}

describe("native ROM downloads", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    desktop.value = true;
    notifyRomDownloadCompleted.mockReset();
    setDesktopDownloadProgress.mockReset().mockResolvedValue(undefined);
    deleteNativeRom.mockReset().mockResolvedValue();
    isNativeRomDownloaded.mockReset().mockResolvedValue(false);
    cancelNativeRomDownload.mockReset().mockResolvedValue();
    startNativeRomDownload.mockReset().mockResolvedValue();
    listNativeDownloadedRoms.mockReset().mockResolvedValue([]);
    cancelNativeDownloadedRomScan.mockReset().mockResolvedValue();
    getRoms.mockReset().mockResolvedValue({ data: { items: [] } });
    getRomSimple.mockReset().mockImplementation(({ romId }) =>
      Promise.resolve({ data: rom({ id: romId }) }),
    );
  });

  it("checks and remembers whether the ROM is already local", async () => {
    isNativeRomDownloaded.mockResolvedValue(true);
    const store = useNativeDownloadsStore();

    await expect(store.checkLocalFile(rom())).resolves.toBe(true);
    expect(store.localFiles["snes/game.sfc"]).toBe(true);
    expect(isNativeRomDownloaded).toHaveBeenCalledWith(
      "game.sfc",
      "snes",
      false,
    );
  });

  it("uses the ZIP filename for multi-file ROM checks and deletion", async () => {
    isNativeRomDownloaded.mockResolvedValue(true);
    const store = useNativeDownloadsStore();
    const multiFileRom = rom({
      fs_name: "Final Fantasy VII",
      has_multiple_files: true,
    });

    await expect(store.checkLocalFile(multiFileRom)).resolves.toBe(true);
    expect(isNativeRomDownloaded).toHaveBeenCalledWith(
      "Final Fantasy VII.zip",
      "snes",
      true,
    );
    expect(store.localFiles["snes/Final Fantasy VII.zip"]).toBe(true);

    await store.deleteLocalRom(multiFileRom);
    expect(deleteNativeRom).toHaveBeenCalledWith(
      "Final Fantasy VII.zip",
      "snes",
      true,
    );
  });

  it("matches the filesystem inventory to catalog ROMs and keeps the newest 15", async () => {
    const { platformFixture } = await import("@/utils/platform.fixtures");
    const platforms = (await import("@/stores/platforms")).default();
    platforms.set([platformFixture({ id: 1, fs_slug: "snes" })]);

    const inventory = Array.from({ length: 18 }, (_, index) => ({
      platformSlug: "snes",
      fileName: `game-${index + 1}.sfc`,
      isDirectory: false,
      installedAtMs: 1_700_000_000_000 + index,
    }));
    listNativeDownloadedRoms.mockResolvedValue(inventory);
    getRoms.mockResolvedValue({
      data: {
        items: inventory.map((file, index) =>
          rom({ id: index + 1, fs_name: file.fileName }),
        ),
        limit: 200,
      },
    });

    const store = useNativeDownloadsStore();
    store.downloads["snes/game-18.sfc"] = {
      id: "download-active",
      event: "progress",
      rom: rom({ id: 18, fs_name: "game-18.sfc" }),
      downloaded: 1,
      progress: 1,
      speed: 1,
    };

    await store.refreshInstalledRoms();

    expect(store.installedRoms).toHaveLength(15);
    expect(store.installedRoms[0]?.rom.id).toBe(17);
    expect(store.installedRoms.at(-1)?.rom.id).toBe(3);
    expect(getRoms).toHaveBeenCalledWith(
      expect.objectContaining({
        platformIds: [1],
        limit: 200,
        offset: 0,
        withTotal: false,
      }),
    );
  });

  it("matches downloaded archives to multi-file ROMs in the catalog", async () => {
    const { platformFixture } = await import("@/utils/platform.fixtures");
    const platforms = (await import("@/stores/platforms")).default();
    platforms.set([platformFixture({ id: 1, fs_slug: "snes" })]);
    listNativeDownloadedRoms.mockResolvedValue([
      {
        platformSlug: "snes",
        fileName: "Final Fantasy VII.zip",
        isDirectory: false,
        installedAtMs: 1_700_000_000_000,
      },
    ]);
    getRoms.mockResolvedValue({
      data: {
        items: [
          rom({
            fs_name: "Final Fantasy VII",
            has_multiple_files: true,
          }),
        ],
        limit: 200,
      },
    });

    const store = useNativeDownloadsStore();
    await store.refreshInstalledRoms();

    expect(store.installedRoms).toHaveLength(1);
    expect(store.installedRoms[0]?.rom.fs_name).toBe("Final Fantasy VII");
  });

  it("matches extracted multi-file ROM directories in the catalog", async () => {
    const { platformFixture } = await import("@/utils/platform.fixtures");
    const platforms = (await import("@/stores/platforms")).default();
    platforms.set([platformFixture({ id: 1, fs_slug: "snes" })]);
    listNativeDownloadedRoms.mockResolvedValue([
      {
        platformSlug: "snes",
        fileName: "Final Fantasy VII",
        isDirectory: true,
        installedAtMs: 1_700_000_000_000,
      },
    ]);
    getRoms.mockResolvedValue({
      data: {
        items: [
          rom({
            fs_name: "Final Fantasy VII",
            has_multiple_files: true,
          }),
        ],
        limit: 200,
      },
    });

    const store = useNativeDownloadsStore();
    await store.refreshInstalledRoms();

    expect(store.installedRoms).toHaveLength(1);
    expect(store.installedRoms[0]?.rom.fs_name).toBe("Final Fantasy VII");
  });

  it("replaces an in-flight scan with the newest requested scan", async () => {
    let completeFirstScan!: (
      result: Awaited<ReturnType<typeof listNativeDownloadedRoms>>,
    ) => void;
    listNativeDownloadedRoms
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            completeFirstScan = resolve;
          }),
      )
      .mockImplementationOnce(() => {
        completeFirstScan(null);
        return Promise.resolve([]);
      });

    const store = useNativeDownloadsStore();
    const first = store.refreshInstalledRoms();
    await Promise.resolve();
    const second = store.refreshInstalledRoms();
    await Promise.all([first, second]);

    expect(cancelNativeDownloadedRomScan).not.toHaveBeenCalled();
    expect(listNativeDownloadedRoms).toHaveBeenCalledTimes(2);
    expect(store.scanningInstalledRoms).toBe(false);
  });

  it("starts one startup scan and refreshes it every ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const store = useNativeDownloadsStore();
      store.startInstalledRomPolling();
      store.startInstalledRomPolling();
      expect(listNativeDownloadedRoms).toHaveBeenCalledOnce();

      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
      expect(listNativeDownloadedRoms).toHaveBeenCalledTimes(2);

      store.stopInstalledRomPolling();
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
      expect(listNativeDownloadedRoms).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("deletes the local ROM and clears its cached downloaded state", async () => {
    const store = useNativeDownloadsStore();
    store.localFiles["snes/game.sfc"] = true;

    await store.deleteLocalRom(rom());

    expect(deleteNativeRom).toHaveBeenCalledWith("game.sfc", "snes", false);
    expect(store.localFiles["snes/game.sfc"]).toBe(false);
    expect(listNativeDownloadedRoms).toHaveBeenCalledOnce();
  });

  it("keeps the downloaded state when local deletion fails", async () => {
    deleteNativeRom.mockRejectedValueOnce(new Error("permission denied"));
    const store = useNativeDownloadsStore();
    store.localFiles["snes/game.sfc"] = true;

    await expect(store.deleteLocalRom(rom())).rejects.toThrow(
      "permission denied",
    );
    expect(store.localFiles["snes/game.sfc"]).toBe(true);
  });

  it("does not delete a ROM while its native download is active", async () => {
    const store = useNativeDownloadsStore();
    store.downloads["snes/game.sfc"] = {
      id: "download-1",
      event: "started",
      rom: rom(),
      downloaded: 0,
      progress: 0,
      speed: 0,
    };

    await expect(store.deleteLocalRom(rom())).rejects.toThrow(
      "Cannot delete a ROM while it is downloading.",
    );
    expect(deleteNativeRom).not.toHaveBeenCalled();
  });

  it("allows deleting a ROM after its download has finished", async () => {
    const game = rom();
    const store = useNativeDownloadsStore();
    store.downloads["snes/game.sfc"] = {
      id: "download-1",
      event: "finished",
      rom: game,
      downloaded: game.fs_size_bytes,
      progress: 100,
      speed: 0,
    };

    await store.deleteLocalRom(game);

    expect(deleteNativeRom).toHaveBeenCalledWith("game.sfc", "snes", false);
    expect(store.localFiles["snes/game.sfc"]).toBe(false);
  });

  it("updates progress and marks the ROM local when finished", async () => {
    let emit: ((event: NativeDownloadEvent) => void) | undefined;
    startNativeRomDownload.mockImplementation((_id, _romId, onEvent) => {
      emit = onEvent;
      return Promise.resolve();
    });
    const store = useNativeDownloadsStore();
    const pending = store.downloadRom(rom());

    await vi.waitFor(() =>
      expect(startNativeRomDownload).toHaveBeenCalledOnce(),
    );
    const id = store.downloads["snes/game.sfc"]?.id;
    expect(id).toBeTruthy();
    emit?.({ event: "started", id: id! });
    emit?.({
      event: "progress",
      id: id!,
      downloaded: 512,
      progress: 50,
      speed: 1,
    });

    expect(store.downloads["snes/game.sfc"]).toMatchObject({
      event: "progress",
      rom: rom(),
      downloaded: 512,
      progress: 50,
      speed: 1,
    });

    emit?.({ event: "finished", id: id! });
    await expect(pending).resolves.toBeUndefined();
    expect(store.downloads["snes/game.sfc"]).toMatchObject({
      id,
      event: "finished",
      downloaded: 1024,
      progress: 100,
      speed: 0,
    });
    expect(store.localFiles["snes/game.sfc"]).toBe(true);
    expect(notifyRomDownloadCompleted).toHaveBeenCalledWith("Metroid");
    expect(listNativeDownloadedRoms).toHaveBeenCalledOnce();

    await store.cancelDownload(id!);
    expect(cancelNativeRomDownload).not.toHaveBeenCalled();

    store.dismissDownload(id!);
    expect(store.downloads["snes/game.sfc"]).toBeUndefined();
  });

  it("shows the oldest download and advances to the next one on completion", async () => {
    const emitters: Array<(event: NativeDownloadEvent) => void> = [];
    startNativeRomDownload.mockImplementation((_id, _romId, onEvent) => {
      emitters.push(onEvent);
      return Promise.resolve();
    });

    const store = useNativeDownloadsStore();
    const firstPending = store.downloadRom(rom());
    const secondRom = rom({
      id: 8,
      fs_name: "second.sfc",
      name: "Second",
    });
    const secondPending = store.downloadRom(secondRom);

    await vi.waitFor(() =>
      expect(startNativeRomDownload).toHaveBeenCalledTimes(2),
    );
    const firstId = store.downloads["snes/game.sfc"]?.id;
    const secondId = store.downloads["snes/second.sfc"]?.id;
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();

    emitters[0]?.({ event: "started", id: firstId! });
    emitters[1]?.({ event: "started", id: secondId! });
    emitters[0]?.({
      event: "progress",
      id: firstId!,
      downloaded: 400,
      progress: 40,
      speed: 1,
    });
    emitters[1]?.({
      event: "progress",
      id: secondId!,
      downloaded: 750,
      progress: 75,
      speed: 1,
    });

    expect(setDesktopDownloadProgress).toHaveBeenLastCalledWith(40, false);

    emitters[0]?.({ event: "finished", id: firstId! });
    await expect(firstPending).resolves.toBeUndefined();
    expect(setDesktopDownloadProgress).toHaveBeenLastCalledWith(75, false);

    emitters[1]?.({ event: "cancelled", id: secondId! });
    await expect(secondPending).resolves.toBeUndefined();
    expect(setDesktopDownloadProgress).toHaveBeenLastCalledWith(null);
  });

  it("limits native downloads to three and starts queued ROMs as slots free up", async () => {
    const emitters: Array<(event: NativeDownloadEvent) => void> = [];
    startNativeRomDownload.mockImplementation((_id, _romId, onEvent) => {
      emitters.push(onEvent);
      return Promise.resolve();
    });

    const games = [
      rom(),
      rom({ id: 8, fs_name: "second.sfc" }),
      rom({ id: 9, fs_name: "third.sfc" }),
      rom({ id: 10, fs_name: "fourth.sfc" }),
    ];
    const store = useNativeDownloadsStore();
    const pending = games.map((game) => store.downloadRom(game));

    await vi.waitFor(() =>
      expect(startNativeRomDownload).toHaveBeenCalledTimes(3),
    );
    const ids = games.map(
      (game) => store.downloads[`snes/${game.fs_name}`]?.id,
    );
    expect(ids.every(Boolean)).toBe(true);
    expect(store.downloads["snes/fourth.sfc"]?.event).toBe("waiting");
    expect(emitters).toHaveLength(3);
    expect(
      JSON.parse(
        localStorage.getItem(
          getPersistedDownloadsStorageKey("https://romm.example"),
        ) ?? "{}",
      ).jobs,
    ).toHaveLength(4);

    emitters[0]?.({ event: "finished", id: ids[0]! });
    await expect(pending[0]).resolves.toBeUndefined();
    await vi.waitFor(() =>
      expect(startNativeRomDownload).toHaveBeenCalledTimes(4),
    );
    expect(emitters).toHaveLength(4);

    for (const index of [1, 2, 3]) {
      emitters[index]?.({ event: "cancelled", id: ids[index]! });
    }
    await expect(Promise.all(pending.slice(1))).resolves.toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("restores waiting downloads in order after cancelling the old native jobs", async () => {
    persistJobs([
      { id: "old-4", romId: 10, order: 4 },
      { id: "old-2", romId: 8, order: 2 },
      { id: "old-1", romId: 7, order: 1 },
      { id: "old-3", romId: 9, order: 3 },
    ]);
    getRomSimple.mockImplementation(({ romId }: { romId: number }) =>
      Promise.resolve({
        data: rom({ id: romId, fs_name: `game-${romId}.sfc` }),
      }),
    );

    const store = useNativeDownloadsStore();
    await store.restorePendingDownloads();

    expect(cancelNativeRomDownload.mock.calls.map(([id]) => id)).toEqual([
      "old-1",
      "old-2",
      "old-3",
      "old-4",
    ]);
    await vi.waitFor(() =>
      expect(startNativeRomDownload).toHaveBeenCalledTimes(3),
    );
    expect(store.downloads["snes/game-10.sfc"]?.event).toBe("waiting");
    const persisted = JSON.parse(
      localStorage.getItem(
        getPersistedDownloadsStorageKey("https://romm.example"),
      ) ?? "{}",
    ) as { jobs: Array<{ romId: number }> };
    expect(persisted.jobs.map(({ romId }) => romId)).toEqual([7, 8, 9, 10]);
  });

  it("drops restored jobs that completed before the page returned", async () => {
    persistJobs([{ id: "old-1", romId: 7, order: 1 }]);
    isNativeRomDownloaded.mockResolvedValue(true);
    getRomSimple.mockResolvedValue({ data: rom() });

    const store = useNativeDownloadsStore();
    await store.restorePendingDownloads();

    expect(startNativeRomDownload).not.toHaveBeenCalled();
    expect(store.localFiles["snes/game.sfc"]).toBe(true);
    expect(
      localStorage.getItem(
        getPersistedDownloadsStorageKey("https://romm.example"),
      ),
    ).toBeNull();
  });

  it("clears failed downloads and rejects with the native error", async () => {
    let emit: ((event: NativeDownloadEvent) => void) | undefined;
    startNativeRomDownload.mockImplementation((_id, _romId, onEvent) => {
      emit = onEvent;
      return Promise.resolve();
    });
    const store = useNativeDownloadsStore();
    const pending = store.downloadRom(rom());

    await vi.waitFor(() =>
      expect(startNativeRomDownload).toHaveBeenCalledOnce(),
    );
    const id = store.downloads["snes/game.sfc"]?.id;
    emit?.({ event: "failed", id: id! });

    await expect(pending).rejects.toThrow("native download failed");
    expect(store.downloads["snes/game.sfc"]).toBeUndefined();
    expect(store.localFiles["snes/game.sfc"]).toBe(false);
    expect(notifyRomDownloadCompleted).not.toHaveBeenCalled();
  });

  it("cancels a native job even while its status is waiting", async () => {
    let emit: ((event: NativeDownloadEvent) => void) | undefined;
    startNativeRomDownload.mockImplementation((_id, _romId, onEvent) => {
      emit = onEvent;
      return Promise.resolve();
    });
    const store = useNativeDownloadsStore();
    const pending = store.downloadRom(rom());

    await vi.waitFor(() =>
      expect(startNativeRomDownload).toHaveBeenCalledOnce(),
    );
    const id = store.downloads["snes/game.sfc"]?.id;
    expect(id).toBeTruthy();

    await store.cancelDownload(id!);
    expect(cancelNativeRomDownload).toHaveBeenCalledWith(id);
    expect(
      localStorage.getItem(
        getPersistedDownloadsStorageKey("https://romm.example"),
      ),
    ).toBeNull();

    emit?.({ event: "started", id: id! });

    emit?.({ event: "cancelled", id: id! });
    await expect(pending).resolves.toBeUndefined();
    expect(notifyRomDownloadCompleted).not.toHaveBeenCalled();
  });

  it("requests cancellation immediately once the native stream has started", async () => {
    const store = useNativeDownloadsStore();
    store.downloads["snes/game.sfc"] = {
      id: "download-1",
      event: "started",
      rom: rom(),
      downloaded: 0,
      progress: 0,
      speed: 0,
    };

    await store.cancelDownload("download-1");

    expect(cancelNativeRomDownload).toHaveBeenCalledWith("download-1");
  });

  it("does not invoke native commands in a browser", async () => {
    desktop.value = false;
    const store = useNativeDownloadsStore();

    await expect(store.checkLocalFile(rom())).resolves.toBe(false);
    expect(isNativeRomDownloaded).not.toHaveBeenCalled();
  });
});
