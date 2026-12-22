import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  emit: vi.fn(),
  focusListener: undefined as
    | ((event: { payload: boolean }) => void)
    | undefined,
  invoke: vi.fn(),
  isFocused: vi.fn(),
  onFocusChanged: vi.fn(),
  t: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isFocused: mocks.isFocused,
    onFocusChanged: mocks.onFocusChanged,
  }),
}));

vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: () => true,
}));

vi.mock("@/locales", () => ({
  default: { global: { t: mocks.t } },
}));

vi.mock("@/plugins", () => ({
  emitter: { emit: mocks.emit },
}));

const { initializeDesktopNotifications, notifyRomDownloadCompleted } =
  await import("@/services/desktopNotifications");

describe("desktop ROM download notifications", () => {
  beforeEach(async () => {
    mocks.emit.mockReset();
    mocks.focusListener?.({ payload: true });
    mocks.isFocused.mockResolvedValue(true);
    mocks.invoke.mockReset().mockResolvedValue(undefined);
    mocks.onFocusChanged.mockReset().mockImplementation((listener) => {
      mocks.focusListener = listener;
      return Promise.resolve(vi.fn());
    });
    mocks.t.mockReset().mockReturnValue("Metroid has been downloaded");

    await initializeDesktopNotifications();
    mocks.focusListener?.({ payload: true });
  });

  it("shows an in-app snackbar while the window is focused", async () => {
    await notifyRomDownloadCompleted("Metroid");

    expect(mocks.emit).toHaveBeenCalledWith("snackbarShow", {
      msg: "Metroid has been downloaded",
      color: "success",
      icon: "mdi-check-circle-outline",
    });
    expect(mocks.t).toHaveBeenCalledWith("play.native-rom-downloaded", {
      name: "Metroid",
    });
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("sends an OS notification while the window is unfocused", async () => {
    mocks.focusListener?.({ payload: false });

    await notifyRomDownloadCompleted("Metroid");

    expect(mocks.invoke).toHaveBeenCalledWith(
      "plugin:notification|notify",
      {
        options: {
          title: "Rommate",
          body: "Metroid has been downloaded",
        },
      },
    );
    expect(mocks.emit).not.toHaveBeenCalled();
  });

  it("handles native notification failures without throwing", async () => {
    mocks.focusListener?.({ payload: false });
    mocks.invoke.mockRejectedValue(new Error("notification unavailable"));

    await expect(
      notifyRomDownloadCompleted("Metroid"),
    ).resolves.toBeUndefined();

    expect(mocks.invoke).toHaveBeenCalledOnce();
  });
});
