import { describe, expect, it, vi } from "vitest";
import { isRommateDesktop } from "@/services/desktopServer";
import { io } from "socket.io-client";

vi.mock("@/services/desktopServer", () => ({
  isRommateDesktop: vi.fn(),
}));
vi.mock("socket.io-client", () => ({ io: vi.fn() }));

describe("RomM socket transport", () => {
  it.each([
    { desktop: true, transports: ["polling"] },
    { desktop: false, transports: ["websocket", "polling"] },
  ])("uses same-origin transports $transports", async ({ desktop, transports }) => {
    vi.resetModules();
    vi.mocked(io).mockClear();
    vi.mocked(isRommateDesktop).mockReturnValue(desktop);

    await import("@/services/socket");

    expect(io).toHaveBeenCalledExactlyOnceWith({
      path: "/ws/socket.io/",
      transports,
      autoConnect: false,
    });
  });
});
