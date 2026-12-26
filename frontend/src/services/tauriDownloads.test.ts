import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  invoke: vi.fn(),
  channel: null as { onmessage?: (event: unknown) => void } | null,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: harness.invoke,
  Channel: class {
    onmessage?: (event: unknown) => void;

    constructor() {
      harness.channel = this;
    }
  },
}));

const {
  cancelNativeRomDownload,
  cancelNativeDownloadedRomScan,
  deleteNativeRom,
  isNativeRomDownloaded,
  listNativeDownloadedRoms,
  openNativeDownloadDirectory,
  startNativeRomDownload,
} = await import("@/services/tauriDownloads");

describe("Tauri ROM downloads", () => {
  beforeEach(() => {
    harness.invoke.mockReset().mockResolvedValue(undefined);
    harness.channel = null;
  });

  it("checks the local path through the Tauri command", async () => {
    harness.invoke.mockResolvedValue(true);

    await expect(
      isNativeRomDownloaded("game.sfc", "snes", false),
    ).resolves.toBe(true);
    expect(harness.invoke).toHaveBeenCalledWith("command_is_file_downloaded", {
      fileName: "game.sfc",
      platformSlug: "snes",
      isMultiFile: false,
    });
  });

  it("marks multi-file downloads for extracted-folder checks", async () => {
    harness.invoke.mockResolvedValue(true);

    await expect(
      isNativeRomDownloaded("game.zip", "gamecube", true),
    ).resolves.toBe(true);
    expect(harness.invoke).toHaveBeenCalledWith("command_is_file_downloaded", {
      fileName: "game.zip",
      platformSlug: "gamecube",
      isMultiFile: true,
    });
  });

  it("lists downloaded ROM identities and install timestamps", async () => {
    const inventory = [
      {
        platformSlug: "snes",
        fileName: "game.sfc",
        isDirectory: false,
        installedAtMs: 1_700_000_000_000,
      },
    ];
    harness.invoke.mockResolvedValue(inventory);

    await expect(listNativeDownloadedRoms("scan-1")).resolves.toEqual(inventory);
    expect(harness.invoke).toHaveBeenCalledWith(
      "command_list_downloaded_roms",
      { scanId: "scan-1" },
    );
  });

  it("cancels a filesystem inventory scan by its ID", async () => {
    await cancelNativeDownloadedRomScan("scan-1");

    expect(harness.invoke).toHaveBeenCalledWith(
      "command_cancel_downloaded_rom_scan",
      { scanId: "scan-1" },
    );
  });

  it("deletes a single-file ROM through the Tauri command", async () => {
    await deleteNativeRom("game.sfc", "snes");

    expect(harness.invoke).toHaveBeenCalledWith(
      "command_delete_downloaded_rom",
      { fileName: "game.sfc", platformSlug: "snes", isMultiFile: false },
    );
  });

  it("marks multi-file ROM deletions so extracted directories are removed", async () => {
    await deleteNativeRom("game.zip", "gamecube", true);

    expect(harness.invoke).toHaveBeenCalledWith(
      "command_delete_downloaded_rom",
      { fileName: "game.zip", platformSlug: "gamecube", isMultiFile: true },
    );
  });

  it("opens the ROM platform's download directory", async () => {
    await openNativeDownloadDirectory("snes");

    expect(harness.invoke).toHaveBeenCalledWith(
      "command_open_download_directory",
      { platformSlug: "snes" },
    );
  });

  it("cancels a native ROM download by its ID", async () => {
    await cancelNativeRomDownload("download-1");

    expect(harness.invoke).toHaveBeenCalledWith("command_cancel_download", {
      id: "download-1",
    });
  });

  it("starts a ROM download and forwards channel events", async () => {
    const onEvent = vi.fn();

    await startNativeRomDownload("download-1", 7, onEvent);
    harness.channel?.onmessage?.({ event: "started", id: "download-1" });

    expect(harness.invoke).toHaveBeenCalledWith(
      "command_download_rom",
      expect.objectContaining({
        id: "download-1",
        romId: 7,
        onEvent: expect.anything(),
      }),
    );
    expect(onEvent).toHaveBeenCalledWith({
      event: "started",
      id: "download-1",
    });
  });
});
