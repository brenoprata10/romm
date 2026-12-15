import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const { canPlayWithRetroArch, getRetroarchSetupFailure, playDownloadedRom } =
  await import("@/services/retroarch");

describe("downloaded ROM RetroArch launch", () => {
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined);
  });

  it("recognizes the platforms with a configured core", () => {
    expect(canPlayWithRetroArch("snes")).toBe(true);
    expect(canPlayWithRetroArch("dc")).toBe(true);
    expect(canPlayWithRetroArch("dreamcast")).toBe(true);
    expect(canPlayWithRetroArch("unknown-platform")).toBe(false);
  });

  it("invokes the native RetroArch command with the ROM path and core", async () => {
    await playDownloadedRom({
      id: 7,
      fs_name: "game.sfc",
      platform_fs_slug: "Nintendo",
      platform_slug: "snes",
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
      playDownloadedRom({
        id: 7,
        fs_name: "game.rom",
        platform_fs_slug: "other",
        platform_slug: "unknown-platform",
      }),
    ).rejects.toThrow("No RetroArch core is configured");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("selects the Flycast core for Dreamcast", async () => {
    await playDownloadedRom({
      id: 7,
      fs_name: "game.cdi",
      platform_fs_slug: "Dreamcast",
      platform_slug: "dc",
    });

    expect(invoke).toHaveBeenCalledWith(
      "command_play_retroarch_game",
      expect.objectContaining({ core: "flycast" }),
    );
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
