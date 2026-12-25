import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleDesktopExternalLinkClick } from "./desktopExternalLinks";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  isDesktop: true,
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: () => mocks.isDesktop,
}));

function clickEvent() {
  return new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    button: 0,
  });
}

describe("handleDesktopExternalLinkClick", () => {
  beforeEach(() => {
    mocks.invoke.mockReset().mockResolvedValue(undefined);
    mocks.isDesktop = true;
  });

  it("opens supported external links through the Tauri command", () => {
    const event = clickEvent();

    handleDesktopExternalLinkClick(event, "https://store.steampowered.com");

    expect(event.defaultPrevented).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith("command_open_external_url", {
      url: "https://store.steampowered.com/",
    });
  });

  it("leaves same-origin links to normal app navigation", () => {
    const event = clickEvent();

    handleDesktopExternalLinkClick(event, "/settings");

    expect(event.defaultPrevented).toBe(false);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("preserves browser links outside the desktop app", () => {
    mocks.isDesktop = false;
    const event = clickEvent();

    handleDesktopExternalLinkClick(event, "https://store.steampowered.com");

    expect(event.defaultPrevented).toBe(false);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
