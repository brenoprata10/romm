import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RButton from "./RButton.vue";

const mocks = vi.hoisted(() => ({
  handleClick: vi.fn(),
}));

vi.mock("@/services/desktopExternalLinks", () => ({
  handleDesktopExternalLinkClick: mocks.handleClick,
}));

describe("RButton external links", () => {
  beforeEach(() => {
    mocks.handleClick.mockReset();
  });

  it("delegates href clicks to the shared desktop link handler", async () => {
    const wrapper = mount(RButton, {
      props: {
        href: "https://store.steampowered.com",
        target: "_blank",
      },
    });

    await wrapper.trigger("click", { button: 0 });

    expect(mocks.handleClick).toHaveBeenCalledWith(
      expect.any(MouseEvent),
      "https://store.steampowered.com",
    );
  });
});
