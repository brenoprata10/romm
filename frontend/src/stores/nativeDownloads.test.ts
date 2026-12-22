import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeDownloadEvent } from "@/services/tauriDownloads";
import type { SimpleRom } from "@/stores/roms";
import { romFixture } from "@/utils/rom.fixtures";

const desktop = vi.hoisted(() => ({ value: true }));
const notifyRomDownloadCompleted = vi.fn();
const setDesktopDownloadProgress = vi.fn();
const isNativeRomDownloaded = vi.fn(
  (_fileName: string, _platformSlug: string) => Promise.resolve(false),
);
const deleteNativeRom = vi.fn(
  (_fileName: string, _platformSlug: string) => Promise.resolve(),
);
const cancelNativeRomDownload = vi.fn((_id: string) => Promise.resolve());
const startNativeRomDownload = vi.fn(
  (
    _id: string,
    _romId: number,
    _onEvent: (event: NativeDownloadEvent) => void,
  ) => Promise.resolve(),
);

vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: () => desktop.value,
}));
vi.mock("@/services/desktopNotifications", () => ({
  notifyRomDownloadCompleted,
}));
vi.mock("@/services/desktopDownloadProgress", () => ({
  setDesktopDownloadProgress,
}));
vi.mock("@/services/tauriDownloads", () => ({
  cancelNativeRomDownload,
  deleteNativeRom,
  isNativeRomDownloaded,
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

describe("native ROM downloads", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    desktop.value = true;
    notifyRomDownloadCompleted.mockReset();
    setDesktopDownloadProgress.mockReset().mockResolvedValue(undefined);
    deleteNativeRom.mockReset().mockResolvedValue();
    isNativeRomDownloaded.mockReset().mockResolvedValue(false);
    cancelNativeRomDownload.mockReset().mockResolvedValue();
    startNativeRomDownload.mockReset().mockResolvedValue();
  });

  it("checks and remembers whether the ROM is already local", async () => {
    isNativeRomDownloaded.mockResolvedValue(true);
    const store = useNativeDownloadsStore();

    await expect(store.checkLocalFile(rom())).resolves.toBe(true);
    expect(store.localFiles["snes/game.sfc"]).toBe(true);
    expect(isNativeRomDownloaded).toHaveBeenCalledWith("game.sfc", "snes");
  });

  it("deletes the local ROM and clears its cached downloaded state", async () => {
    const store = useNativeDownloadsStore();
    store.localFiles["snes/game.sfc"] = true;

    await store.deleteLocalRom(rom());

    expect(deleteNativeRom).toHaveBeenCalledWith("game.sfc", "snes");
    expect(store.localFiles["snes/game.sfc"]).toBe(false);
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

    expect(deleteNativeRom).toHaveBeenCalledWith("game.sfc", "snes");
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

  it("waits until the native stream starts before cancelling", async () => {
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
    expect(cancelNativeRomDownload).not.toHaveBeenCalled();

    emit?.({ event: "started", id: id! });
    expect(cancelNativeRomDownload).toHaveBeenCalledWith(id);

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
