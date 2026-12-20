import { describe, expect, it, vi } from "vitest";
import {
  getRommProxyOrigin,
  isRommateDesktop,
} from "@/services/desktopServer";
import { io } from "socket.io-client";

vi.mock("@/services/desktopServer", () => ({
  getRommProxyOrigin: vi.fn(),
  isRommateDesktop: vi.fn(),
}));
vi.mock("socket.io-client", () => ({ io: vi.fn() }));

describe("RomM socket transport", () => {
  it.each([
    { desktop: true, transports: ["websocket"] },
    { desktop: false, transports: ["websocket", "polling"] },
  ])("uses same-origin transports $transports", async ({ desktop, transports }) => {
    vi.resetModules();
    vi.mocked(io).mockClear();
    vi.mocked(isRommateDesktop).mockReturnValue(desktop);
    vi.mocked(getRommProxyOrigin).mockReturnValue(undefined);

    await import("@/services/socket");

    expect(io).toHaveBeenCalledExactlyOnceWith(undefined, {
      path: "/ws/socket.io/",
      transports,
      autoConnect: false,
    });
  });
});
