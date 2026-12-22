import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isDesktop: true,
  setProgressBar: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ setProgressBar: mocks.setProgressBar }),
  ProgressBarStatus: {
    Indeterminate: "indeterminate",
    None: "none",
    Normal: "normal",
  },
}));

vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: () => mocks.isDesktop,
}));

const { setDesktopDownloadProgress } = await import(
  "@/services/desktopDownloadProgress"
);

describe("desktop download progress", () => {
  beforeEach(() => {
    mocks.isDesktop = true;
    mocks.setProgressBar.mockReset().mockResolvedValue(undefined);
  });

  it("shows an indeterminate indicator before progress is available", async () => {
    await setDesktopDownloadProgress(0, true);

    expect(mocks.setProgressBar).toHaveBeenCalledWith({
      status: "indeterminate",
    });
  });

  it("sets bounded percentage progress and clears the indicator", async () => {
    await setDesktopDownloadProgress(42.7);
    await setDesktopDownloadProgress(120);
    await setDesktopDownloadProgress(null);

    expect(mocks.setProgressBar.mock.calls).toEqual([
      [{ status: "normal", progress: 43 }],
      [{ status: "normal", progress: 100 }],
      [{ status: "none" }],
    ]);
  });

  it("does not call the native API in a browser", async () => {
    mocks.isDesktop = false;

    await setDesktopDownloadProgress(50);

    expect(mocks.setProgressBar).not.toHaveBeenCalled();
  });

  it("handles native API failures without rejecting", async () => {
    mocks.setProgressBar.mockRejectedValue(new Error("unsupported"));

    await expect(setDesktopDownloadProgress(50)).resolves.toBeUndefined();
  });
});
