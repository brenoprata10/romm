import { mount } from "@vue/test-utils";
import mitt from "mitt";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick } from "vue";
import { RTooltip } from "@/lib";
import storeHeartbeat from "@/stores/heartbeat";
import type { Events } from "@/types/emitter";
import AboutDialog from "./AboutDialog.vue";

vi.mock("vue-i18n");
const externalLinkMock = vi.hoisted(() => ({ handleClick: vi.fn() }));
vi.mock("@/services/desktopExternalLinks", () => ({
  handleDesktopExternalLinkClick: externalLinkMock.handleClick,
}));
vi.mock("@tauri-apps/api/app", () => ({
  getVersion: vi.fn().mockResolvedValue("0.3.1"),
}));
vi.mock("@/services/desktopServer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/desktopServer")>()),
  isRommateDesktop: () => true,
}));

// happy-dom has no ResizeObserver that fires, so the test lays the grid out.
const resize = vi.hoisted(() => ({ layout: () => {} }));
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useResizeObserver: (_target: unknown, callback: () => void) => {
    resize.layout = callback;
  },
}));

async function open() {
  const emitter = mitt<Events>();
  const wrapper = mount(AboutDialog, {
    global: {
      provide: { emitter },
      stubs: {
        RDialog: defineComponent({
          props: { modelValue: { type: Boolean, default: false } },
          template: `<div v-if="modelValue"><slot name="content" /></div>`,
        }),
      },
    },
  });
  emitter.emit("showAboutDialog", null);
  await nextTick();
  return wrapper;
}

function size(wrapper: Awaited<ReturnType<typeof open>>, content: number) {
  const value = wrapper.find(".r-about__value").element;
  Object.defineProperty(value, "scrollWidth", {
    value: content,
    configurable: true,
  });
  Object.defineProperty(value, "clientWidth", {
    value: 120,
    configurable: true,
  });
}

async function layOut(
  wrapper: Awaited<ReturnType<typeof open>>,
  content: number,
) {
  size(wrapper, content);
  resize.layout();
  await nextTick();
}

describe("AboutDialog", () => {
  it("shows the Rommate version and source links in the desktop app", async () => {
    const wrapper = await open();

    await vi.waitFor(() => {
      expect(
        wrapper
          .find('a[href="https://github.com/brenoprata10/rommate/releases/latest"]')
          .text(),
      ).toContain("0.3.1");
    });

    expect(
      wrapper
        .find('a[href="https://github.com/brenoprata10/rommate"]')
        .text(),
    ).toContain("GitHub");
    expect(
      wrapper.find('a[href="https://github.com/sponsors/brenoprata10"]').text(),
    ).toContain("GitHub Sponsors");
    expect(wrapper.find(".r-about__section-title").text()).toBe("Rommate");
  });

  it("routes About links through the desktop external-link handler", async () => {
    externalLinkMock.handleClick.mockClear();
    const wrapper = await open();
    const link = wrapper.find('a[href="https://docs.romm.app"]');

    await link.trigger("click");

    expect(externalLinkMock.handleClick).toHaveBeenCalledWith(
      expect.any(MouseEvent),
      "https://docs.romm.app",
    );
  });

  // Ready before any hover, as RTooltip decides on the pointer's arrival.
  it("shows a value cut off by its tile in a tooltip", async () => {
    const wrapper = await open();

    await layOut(wrapper, 480);

    expect(wrapper.findComponent(RTooltip).props("disabled")).toBe(false);
  });

  it("measures a value that changes without the grid resizing", async () => {
    const wrapper = await open();
    await layOut(wrapper, 60);

    size(wrapper, 480);
    const heartbeat = storeHeartbeat();
    heartbeat.value = {
      ...heartbeat.value,
      SYSTEM: {
        ...heartbeat.value.SYSTEM,
        VERSION: "development",
        GIT_BRANCH: "claude/a-branch-name-too-long-for-its-tile",
      },
    };
    await nextTick();

    expect(wrapper.findComponent(RTooltip).props("disabled")).toBe(false);
  });

  it("keeps quiet about a value that fits", async () => {
    const wrapper = await open();

    await layOut(wrapper, 60);

    expect(wrapper.findComponent(RTooltip).props("disabled")).toBe(true);
  });
});
