import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserDeviceId, cachedBrowserDeviceId } from "./browserDevice";

const mocks = vi.hoisted(() => ({
  registerDevice: vi.fn(),
  isRommateDesktop: vi.fn(),
}));

vi.mock("@/services/api/sync", () => ({
  default: { registerDevice: mocks.registerDevice },
}));

vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: mocks.isRommateDesktop,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  localStorage.clear();
  mocks.registerDevice.mockReset();
  mocks.isRommateDesktop.mockReturnValue(false);
  mocks.registerDevice.mockResolvedValue({ data: { device_id: "device-1" } });
});

describe("browserDeviceId", () => {
  it("registers this browser under one id across accounts", async () => {
    expect(await browserDeviceId(1)).toBe("device-1");
    await browserDeviceId(2);

    expect(mocks.registerDevice).toHaveBeenCalledTimes(2);
    const [first, second] = mocks.registerDevice.mock.calls.map(
      ([payload]) => payload,
    );
    expect(first).toMatchObject({
      platform: "Web",
      sync_mode: "api",
      allow_existing: true,
    });
    expect(first.hostname).toBeTruthy();
    expect(second.hostname).toBe(first.hostname);
  });

  it("uses the Rommate name instead of the WebView browser name on desktop", async () => {
    mocks.isRommateDesktop.mockReturnValue(true);
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    });

    await browserDeviceId(1);

    expect(mocks.registerDevice).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Rommate on macOS" }),
    );
  });

  it("registers again each time, so a removed device comes back", async () => {
    await browserDeviceId(1);
    mocks.registerDevice.mockResolvedValue({ data: { device_id: "device-2" } });

    expect(await browserDeviceId(1)).toBe("device-2");
    expect(cachedBrowserDeviceId(1)).toBe("device-2");
  });

  it("falls back to the cached device when the server is unreachable", async () => {
    await browserDeviceId(1);
    mocks.registerDevice.mockRejectedValue(new AxiosError("offline", "ERR"));

    expect(await browserDeviceId(1)).toBe("device-1");
  });

  it("gives no device to an account that cannot register one", async () => {
    mocks.registerDevice.mockRejectedValue(
      new AxiosError("forbidden", "ERR", undefined, undefined, {
        status: 403,
        statusText: "",
        data: null,
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );

    expect(await browserDeviceId(1)).toBeNull();
  });
});
