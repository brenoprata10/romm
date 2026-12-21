import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Update } from "@tauri-apps/plugin-updater";

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  invoke: vi.fn(),
  isRommateDesktop: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: mocks.check }));
vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: mocks.isRommateDesktop,
}));

import { checkAndInstallDesktopUpdate } from "./desktopUpdater";

type DownloadEvent = Parameters<
  NonNullable<Parameters<Update["downloadAndInstall"]>[0]>
>[0];

describe("checkAndInstallDesktopUpdate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRommateDesktop.mockReturnValue(false);
  });

  it("does not check for updates in a browser", async () => {
    const onProgress = vi.fn();

    await expect(checkAndInstallDesktopUpdate(onProgress)).resolves.toBe(false);

    expect(mocks.check).not.toHaveBeenCalled();
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("leaves the app unchanged when no update is available", async () => {
    mocks.isRommateDesktop.mockReturnValue(true);
    mocks.check.mockResolvedValue(null);

    await expect(checkAndInstallDesktopUpdate(vi.fn())).resolves.toBe(false);

    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("reports download and install progress, then restarts", async () => {
    mocks.isRommateDesktop.mockReturnValue(true);
    const update = {
      downloadAndInstall: vi.fn(
        async (onEvent: (event: DownloadEvent) => void) => {
          onEvent({ event: "Started", data: { contentLength: 100 } });
          onEvent({ event: "Progress", data: { chunkLength: 36 } });
          onEvent({ event: "Finished" });
        },
      ),
    };
    mocks.check.mockResolvedValue(update);
    const onProgress = vi.fn();

    await expect(checkAndInstallDesktopUpdate(onProgress)).resolves.toBe(true);

    expect(onProgress).toHaveBeenCalledWith({
      phase: "Downloading update",
      progress: null,
    });
    expect(onProgress).toHaveBeenCalledWith({
      phase: "Downloading update",
      progress: 36,
    });
    expect(onProgress).toHaveBeenCalledWith({
      phase: "Installing update",
      progress: 100,
    });
    expect(mocks.invoke).toHaveBeenCalledWith("command_restart_app");
  });

  it("leaves progress indeterminate when the update size is unknown", async () => {
    mocks.isRommateDesktop.mockReturnValue(true);
    const update = {
      downloadAndInstall: vi.fn(
        async (onEvent: (event: DownloadEvent) => void) => {
          onEvent({ event: "Started", data: {} });
          onEvent({ event: "Progress", data: { chunkLength: 36 } });
        },
      ),
    };
    mocks.check.mockResolvedValue(update);
    const onProgress = vi.fn();

    await checkAndInstallDesktopUpdate(onProgress);

    expect(onProgress).toHaveBeenCalledWith({
      phase: "Downloading update",
      progress: null,
    });
  });
});
