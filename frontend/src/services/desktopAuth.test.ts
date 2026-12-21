import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  desktop: true,
  invoke: vi.fn(),
  createToken: vi.fn(),
  deleteToken: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: () => mocks.desktop,
}));
vi.mock("@/services/api/client-token", () => ({
  default: {
    createToken: mocks.createToken,
    deleteToken: mocks.deleteToken,
  },
}));

import {
  clearRememberedLogin,
  finishRememberedLogin,
  rememberAfterLogin,
  saveRememberedLogin,
} from "./desktopAuth";

beforeEach(() => {
  mocks.desktop = true;
  mocks.invoke.mockReset().mockResolvedValue({
    hadToken: false,
    hadSession: true,
  });
  mocks.createToken.mockReset().mockResolvedValue({
    data: { id: 7, raw_token: "rmm_secret" },
  });
  mocks.deleteToken.mockReset().mockResolvedValue(undefined);
  sessionStorage.clear();
});

describe("saveRememberedLogin", () => {
  it("creates a one-year client token and stores it natively", async () => {
    await saveRememberedLogin(["me.read", "me.write"]);

    expect(mocks.createToken).toHaveBeenCalledWith({
      name: "Rommate desktop",
      scopes: ["me.read", "me.write"],
      expires_in: "1y",
    });
    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_store_persistent_login",
      { tokenId: 7, token: "rmm_secret" },
    );
  });

  it("revokes the server token if secure local storage fails", async () => {
    mocks.invoke.mockRejectedValue(new Error("keyring unavailable"));

    await expect(saveRememberedLogin(["me.read"])).rejects.toThrow(
      "keyring unavailable",
    );
    expect(mocks.deleteToken).toHaveBeenCalledWith(7);
  });

  it("does nothing outside the desktop app", async () => {
    mocks.desktop = false;

    await saveRememberedLogin(["me.read"]);

    expect(mocks.createToken).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});

describe("rememberAfterLogin", () => {
  it("only completes the pending desktop login once", async () => {
    rememberAfterLogin(true);

    await expect(finishRememberedLogin(["me.read"])).resolves.toBe(true);
    await expect(finishRememberedLogin(["me.read"])).resolves.toBe(false);
    expect(mocks.createToken).toHaveBeenCalledTimes(1);
  });

  it("clears a pending request when remembering is disabled", async () => {
    rememberAfterLogin(true);
    rememberAfterLogin(false);

    await expect(finishRememberedLogin(["me.read"])).resolves.toBe(false);
    expect(mocks.createToken).not.toHaveBeenCalled();
  });
});

describe("clearRememberedLogin", () => {
  it("calls the native credential cleanup command", async () => {
    await clearRememberedLogin();

    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_clear_persistent_login",
    );
  });
});
