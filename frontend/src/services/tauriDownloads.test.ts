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
  deleteNativeRom,
  isNativeRomDownloaded,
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

    await expect(isNativeRomDownloaded("game.sfc", "snes")).resolves.toBe(true);
    expect(harness.invoke).toHaveBeenCalledWith("command_is_file_downloaded", {
      fileName: "game.sfc",
      platformSlug: "snes",
    });
  });

  it("deletes only the local ROM path through the Tauri command", async () => {
    await deleteNativeRom("game.sfc", "snes");

    expect(harness.invoke).toHaveBeenCalledWith(
      "command_delete_downloaded_rom",
      { fileName: "game.sfc", platformSlug: "snes" },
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
