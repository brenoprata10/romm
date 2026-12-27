import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
const syncRun = vi.hoisted(() => vi.fn());
const getRom = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => false }));
vi.mock("@/services/api/rom", () => ({ default: { getRom } }));
vi.mock("@/services/retroarchSaveSync", () => ({
  syncRetroarchSaveAndPlay: (options: unknown) => syncRun(options),
}));

const {
  canPlayWithRetroArch,
  getRetroarchSetupFailure,
  isRetroarchSaveConflict,
  isRetroarchSaveUploadFailure,
  playDownloadedRom,
} = await import("@/services/retroarch");

const ROM = {
  id: 7,
  fs_name: "game.sfc",
  fs_name_no_ext: "game",
  platform_fs_slug: "Nintendo",
  platform_slug: "snes",
};

describe("downloaded ROM RetroArch launch", () => {
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined);
    getRom.mockReset().mockResolvedValue({
      data: { user_saves: [], user_channels: [] },
    });
    syncRun
      .mockReset()
      .mockImplementation(async (options: { launch: () => Promise<void> }) => {
        await options.launch();
        return true;
      });
  });

  it("recognizes the platforms with a configured core", () => {
    expect(canPlayWithRetroArch("snes")).toBe(true);
    expect(canPlayWithRetroArch("dc")).toBe(true);
    expect(canPlayWithRetroArch("dreamcast")).toBe(true);
    expect(canPlayWithRetroArch("wii")).toBe(true);
    expect(canPlayWithRetroArch("ps2")).toBe(true);
    expect(canPlayWithRetroArch("unknown-platform")).toBe(false);
  });

  it("runs device sync with the selected core before launching RetroArch", async () => {
    await playDownloadedRom(ROM, 12, true);

    const [options] = syncRun.mock.calls[0] as [
      {
        rom: typeof ROM;
        userId: number;
        recordPlaySession: boolean;
        emulator: string;
      },
    ];
    expect(options).toMatchObject({
      rom: ROM,
      userId: 12,
      recordPlaySession: true,
      emulator: "snes9x",
    });
    expect(invoke).toHaveBeenCalledWith("command_play_retroarch_game", {
      runner: null,
      core: "snes9x",
      romPath: "/Nintendo/game.sfc",
      romId: 7,
      platformPath: "Nintendo",
    });
  });

  it("refuses to launch a platform without a configured core", async () => {
    await expect(
      playDownloadedRom(
        { ...ROM, platform_slug: "unknown-platform" },
        12,
        true,
      ),
    ).rejects.toThrow("No RetroArch core is configured");
    expect(syncRun).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("selects the Flycast core for Dreamcast", async () => {
    await playDownloadedRom(
      {
        ...ROM,
        fs_name: "game.cdi",
        platform_fs_slug: "Dreamcast",
        platform_slug: "dc",
      },
      12,
      false,
    );

    expect(invoke).toHaveBeenCalledWith(
      "command_play_retroarch_game",
      expect.objectContaining({ core: "flycast" }),
    );
  });

  it("selects the Dolphin core for Wii", async () => {
    await playDownloadedRom(
      {
        ...ROM,
        fs_name: "game.iso",
        platform_fs_slug: "Wii",
        platform_slug: "wii",
      },
      12,
      false,
    );

    expect(invoke).toHaveBeenCalledWith(
      "command_play_retroarch_game",
      expect.objectContaining({ core: "dolphin" }),
    );
  });

  it("selects LRPS2 as the default core for PlayStation 2", async () => {
    await playDownloadedRom(
      {
        ...ROM,
        fs_name: "game.iso",
        platform_fs_slug: "PlayStation 2",
        platform_slug: "ps2",
      },
      12,
      false,
    );

    expect(invoke).toHaveBeenCalledWith(
      "command_play_retroarch_game",
      expect.objectContaining({ core: "lrps2" }),
    );
  });

  it("launches the RetroArch core that matches the default cloud channel", async () => {
    getRom.mockResolvedValueOnce({
      data: {
        user_saves: [
          {
            channel_id: "default-channel",
            emulator: "mupen64plus_next",
            slot: "autosave",
          },
        ],
        user_channels: [
          {
            id: "default-channel",
            is_own: true,
            label: "default",
            current: {
              created_at: "2026-12-16T21:00:00Z",
              emulator: "mupen64plus_next",
              save: {
                id: 55,
                file_name: "game.srm",
                download_path: "/api/saves/55/content",
                content_hash: "saved-hash",
                core: "mupen64plus_next",
              },
            },
          },
        ],
      },
    });

    await playDownloadedRom(
      { ...ROM, fs_name: "game.z64", platform_slug: "n64" },
      12,
      true,
    );

    expect(syncRun).toHaveBeenCalledWith(
      expect.objectContaining({
        emulator: "mupen64plus_next",
        channelSave: {
          id: 55,
          fileName: "game.srm",
          downloadPath: "/api/saves/55/content",
          contentHash: "saved-hash",
          snapshotCreatedAt: "2026-12-16T21:00:00Z",
        },
      }),
    );
    expect(invoke).toHaveBeenCalledWith(
      "command_play_retroarch_game",
      expect.objectContaining({ core: "mupen64plus_next" }),
    );
  });

  it("leaves a newer autosave ahead of an older channel snapshot", async () => {
    getRom.mockResolvedValueOnce({
      data: {
        user_saves: [
          {
            channel_id: "default-channel",
            content_hash: "newer-autosave",
            emulator: "mgba",
            slot: "autosave",
            updated_at: "2026-12-16T22:00:00Z",
          },
        ],
        user_channels: [
          {
            id: "default-channel",
            is_own: true,
            label: "default",
            current: {
              created_at: "2026-12-16T21:00:00Z",
              emulator: "mgba",
              save: {
                id: 54,
                file_name: "game.srm",
                download_path: "/api/saves/54/content",
                content_hash: "older-channel-save",
                core: "mgba",
              },
            },
          },
        ],
      },
    });

    await playDownloadedRom(
      { ...ROM, fs_name: "game.gba", platform_slug: "gba" },
      12,
      true,
    );

    expect(syncRun).toHaveBeenCalledWith(
      expect.objectContaining({
        emulator: "mgba",
        channelSave: null,
      }),
    );
  });

  it("recognizes conflicts returned by the local sync flow", () => {
    expect(isRetroarchSaveConflict({ kind: "retroarchSaveConflict" })).toBe(
      true,
    );
    expect(
      isRetroarchSaveConflict({
        message: { kind: "retroarchSaveConflict" },
      }),
    ).toBe(true);
    expect(isRetroarchSaveConflict(new Error("other failure"))).toBe(false);
  });

  it("recognizes a local save upload failure", () => {
    expect(
      isRetroarchSaveUploadFailure({
        kind: "retroarchSaveUploadFailed",
        message: { detail: "upload refused" },
      }),
    ).toBe(true);
  });

  it("recognizes structured missing-core errors", () => {
    expect(
      getRetroarchSetupFailure({
        kind: "retroarchCoreMissing",
        message: { core: "Flycast" },
      }),
    ).toEqual({ kind: "core-missing", core: "Flycast" });
    expect(
      getRetroarchSetupFailure(new Error("RetroArch process exited")),
    ).toBeNull();
  });
});
