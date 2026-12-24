/* eslint-disable vue/one-component-per-file */
import { createPinia, setActivePinia } from "pinia";
import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import type { NativeRomDownload } from "@/stores/nativeDownloads";
import { useNativeDownloadsStore } from "@/stores/nativeDownloads";
import type { SimpleRom } from "@/stores/roms";
import { romFixture } from "@/utils/rom.fixtures";
import ActiveDownloadsWidget from "./ActiveDownloadsWidget.vue";

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock("@/plugins/router", () => ({
  ROUTES: { ROM: "rom" },
}));

vi.mock("@/components/shared/CachedPlatformIcon.vue", () => ({
  default: defineComponent({
    props: {
      slug: { type: String, default: "" },
      name: { type: String, default: "" },
    },
    template: "<i>{{ name }}</i>",
  }),
}));

vi.mock("@/components/shared/GameCover.vue", () => ({
  default: defineComponent({
    props: { title: { type: String, default: "" } },
    template: '<figure :aria-label="title" />',
  }),
}));

vi.mock("@/lib", () => ({
  RButton: defineComponent({
    props: {
      ariaLabel: { type: String, default: "" },
      disabled: { type: Boolean, default: false },
      size: { type: String, default: "default" },
      rounded: { type: String, default: "md" },
    },
    emits: ["click"],
    template:
      '<button :aria-label="ariaLabel" :disabled="disabled" :data-size="size" :data-rounded="rounded" @click="$emit(\'click\')" />',
  }),
  RProgressLinear: defineComponent({
    props: {
      modelValue: { type: Number, default: 0 },
      indeterminate: Boolean,
      ariaLabel: { type: String, default: "" },
      color: { type: String, default: "primary" },
    },
    template:
      '<div class="progress" :data-progress="modelValue" :data-indeterminate="indeterminate" :data-color="color" :aria-label="ariaLabel" />',
  }),
}));

vi.mock("./WidgetCard.vue", () => ({
  default: defineComponent({
    props: {
      title: { type: String, default: "" },
      width: { type: String, default: "220px" },
    },
    template:
      '<section class="widget-card"><h2>{{ title }}</h2><slot name="action" /><slot /></section>',
  }),
}));

const RouterLinkStub = defineComponent({
  props: { to: { type: Object, required: true } },
  template: '<a data-testid="game-link"><slot /></a>',
});

function rom(overrides: Partial<SimpleRom> = {}): SimpleRom {
  return romFixture({
    id: 7,
    name: "Chrono Trigger",
    fs_name: "chrono-trigger.sfc",
    platform_slug: "snes",
    platform_fs_slug: "snes",
    platform_display_name: "Super Nintendo",
    fs_size_bytes: 2 * 1024 ** 2,
    ...overrides,
  });
}

function download(
  game: SimpleRom,
  overrides: Partial<NativeRomDownload> = {},
): NativeRomDownload {
  return {
    id: `download-${game.id}`,
    event: "progress",
    rom: game,
    downloaded: 512 * 1024,
    progress: 25,
    speed: 1,
    ...overrides,
  };
}

function mountWidget() {
  return mount(ActiveDownloadsWidget, {
    global: { stubs: { RouterLink: RouterLinkStub } },
  });
}

describe("ActiveDownloadsWidget", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("hides itself when there are no active downloads", () => {
    const wrapper = mountWidget();

    expect(wrapper.find(".r-widget-downloads").exists()).toBe(false);
  });

  it("renders one card per active download with progress and speed", () => {
    const store = useNativeDownloadsStore();
    const first = rom();
    const second = rom({
      id: 8,
      name: "The Legend of Zelda: The Minish Cap",
      fs_name: "minish-cap.gba",
      platform_slug: "gba",
      platform_fs_slug: "gba",
      platform_display_name: "Game Boy Advance",
    });
    store.downloads = {
      "snes/chrono-trigger.sfc": download(first),
      "gba/minish-cap.gba": download(second, {
        downloaded: 300 * 1024,
        progress: 15,
        speed: 3.2,
      }),
    };

    const wrapper = mountWidget();

    expect(wrapper.findAll(".widget-card")).toHaveLength(2);
    expect(wrapper.text()).toContain("Chrono Trigger");
    expect(wrapper.text()).toContain("The Legend of Zelda: The Minish Cap");
    expect(wrapper.text()).toContain("512 KB / 2 MB");
    expect(wrapper.text()).toContain("1 MB/s");
    expect(wrapper.text()).toContain("3 MB/s");
    const links = wrapper.findAllComponents(RouterLinkStub);
    expect(links).toHaveLength(2);
    expect(links[0]!.props("to")).toEqual({
      name: "rom",
      params: { rom: 7 },
    });
    expect(wrapper.get(".progress").attributes("data-progress")).toBe("25");
    expect(wrapper.get(".r-widget-downloads__item").classes()).toContain(
      "r-asset-fade",
    );
  });

  it("hides the progress bar while a download is starting", () => {
    const store = useNativeDownloadsStore();
    const game = rom();
    store.downloads = {
      "snes/chrono-trigger.sfc": download(game, {
        event: "started",
        downloaded: 0,
        progress: 0,
        speed: 0,
      }),
    };

    const wrapper = mountWidget();

    expect(wrapper.find(".progress").exists()).toBe(false);
    expect(wrapper.text()).toContain("common.loading");
  });

  it("shows waiting while a download is queued", () => {
    const store = useNativeDownloadsStore();
    const game = rom();
    store.downloads = {
      "snes/chrono-trigger.sfc": download(game, {
        event: "waiting",
        downloaded: 0,
        progress: 0,
        speed: 0,
      }),
    };

    const wrapper = mountWidget();

    expect(wrapper.find(".progress").exists()).toBe(false);
    expect(wrapper.text()).toContain("common.waiting");
    expect(wrapper.text()).not.toContain("common.loading");
  });

  it("cancels a download from its card action", async () => {
    const store = useNativeDownloadsStore();
    const game = rom();
    const cancel = vi.spyOn(store, "cancelDownload").mockResolvedValue();
    store.downloads = {
      "snes/chrono-trigger.sfc": download(game),
    };

    const wrapper = mountWidget();
    await wrapper.get("button").trigger("click");

    expect(cancel).toHaveBeenCalledWith("download-7");
    expect(wrapper.get("button").attributes("aria-label")).toBe(
      "common.cancel common.download",
    );
    expect(wrapper.get("button").attributes("data-size")).toBe("x-small");
    expect(wrapper.get("button").attributes("data-rounded")).toBe("md");
  });

  it("keeps completed downloads green until dismissed", async () => {
    const store = useNativeDownloadsStore();
    const game = rom();
    const dismiss = vi.spyOn(store, "dismissDownload");
    store.downloads = {
      "snes/chrono-trigger.sfc": download(game, {
        event: "finished",
        downloaded: game.fs_size_bytes,
        progress: 100,
        speed: 0,
      }),
    };

    const wrapper = mountWidget();

    expect(wrapper.find(".progress").attributes("data-color")).toBe("success");
    expect(wrapper.get(".r-widget-downloads__complete").text()).toBe(
      "settings.completed",
    );
    expect(
      wrapper.get(".r-widget-downloads__complete").classes(),
    ).toContain("r-asset-fade");
    expect(wrapper.text()).not.toContain("common.loading");
    expect(wrapper.get("button").attributes("aria-label")).toBe(
      "common.dismiss",
    );

    await wrapper.get("button").trigger("click");
    expect(dismiss).toHaveBeenCalledWith("download-7");
    expect(wrapper.find(".widget-card").exists()).toBe(false);
  });

  it("renders newly added downloads without replacing existing cards", async () => {
    const store = useNativeDownloadsStore();
    const first = rom();
    store.downloads = {
      "snes/chrono-trigger.sfc": download(first),
    };
    const wrapper = mountWidget();

    store.downloads["gba/minish-cap.gba"] = download(
      rom({
        id: 8,
        name: "The Legend of Zelda: The Minish Cap",
        fs_name: "minish-cap.gba",
        platform_slug: "gba",
        platform_fs_slug: "gba",
        platform_display_name: "Game Boy Advance",
      }),
    );
    await wrapper.vm.$nextTick();

    expect(wrapper.findAll(".widget-card")).toHaveLength(2);
    const items = wrapper.findAll(".r-widget-downloads__item");
    expect(items).toHaveLength(2);
    expect(items[1]!.classes()).toContain("r-asset-fade");
    expect(items[1]!.attributes("style")).toContain("--asset-fade-i: 1");
  });
});
