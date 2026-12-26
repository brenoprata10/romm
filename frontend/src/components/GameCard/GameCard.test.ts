import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { dropSupersededSkip, isTransitionSkipped } from "@/plugins/transition";
import storeGallerySelection from "@/stores/gallerySelection";
import { useNativeDownloadsStore } from "@/stores/nativeDownloads";
import type { SimpleRom } from "@/stores/roms";
import { romFixture } from "@/utils/rom.fixtures";
import GameCard from "./GameCard.vue";

vi.mock("vue-i18n");

function rom(id: number, overrides: Partial<SimpleRom> = {}): SimpleRom {
  return romFixture({
    id,
    name: `Game ${id}`,
    platform_slug: "snes",
    ...overrides,
  });
}

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div />" } },
      { path: "/rom/:id", name: "rom", component: { template: "<div />" } },
    ],
  });
}

async function mountCard(
  romId: number,
  router: Router,
  overrides: Partial<SimpleRom> = {},
) {
  await router.push("/");
  await router.isReady();
  return mount(GameCard, {
    props: {
      rom: rom(romId, overrides),
      selectable: true,
      position: 0,
    },
    global: { plugins: [router] },
  });
}

describe("GameCard selection", () => {
  it("keeps active download progress in the bottom action row", async () => {
    const game = rom(1, {
      fs_name: "game.sfc",
      platform_fs_slug: "snes",
      has_file_on_disk: true,
      fs_size_bytes: 1024,
    });
    const nativeDownloads = useNativeDownloadsStore();
    nativeDownloads.downloads["snes/game.sfc"] = {
      id: "download-1",
      event: "progress",
      rom: game,
      downloaded: 143,
      progress: 14,
      speed: 1,
    };
    const wrapper = await mountCard(1, makeRouter(), game);

    expect(
      wrapper.get(".r-gc__overlay-center").find(".r-download-action").exists(),
    ).toBe(false);
    expect(
      wrapper.get(".r-gc__overlay-bottom").find(".r-download-action").exists(),
    ).toBe(true);

    wrapper.unmount();
    delete nativeDownloads.downloads["snes/game.sfc"];
  });

  it("navigates on a plain click when nothing is selected", async () => {
    const router = makeRouter();
    const wrapper = await mountCard(1, router);

    await wrapper.find(".r-gc").trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe("/rom/1");
    expect(storeGallerySelection().ids).toEqual([]);
  });

  it("skips view transitions when opening game details", async () => {
    const router = makeRouter();
    const wrapper = await mountCard(1, router);

    await wrapper.find(".r-gc").trigger("click");
    await flushPromises();

    expect(isTransitionSkipped({ fullPath: "/rom/1" })).toBe(true);
    dropSupersededSkip({ fullPath: "/" });
  });

  it("toggles instead of navigating once the gallery is in selection mode", async () => {
    const selection = storeGallerySelection();
    selection.toggle(rom(2), 1);

    const router = makeRouter();
    const wrapper = await mountCard(1, router);

    await wrapper.find(".r-gc").trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe("/");
    expect(selection.ids).toEqual([2, 1]);
  });

  it("enters selection mode on a modifier click without navigating", async () => {
    const router = makeRouter();
    const wrapper = await mountCard(1, router);

    await wrapper.find(".r-gc").trigger("click", { ctrlKey: true });
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe("/");
    expect(storeGallerySelection().ids).toEqual([1]);
  });

  it("toggles the card once when the click lands on its checkbox", async () => {
    const selection = storeGallerySelection();
    selection.toggle(rom(2), 1);

    const router = makeRouter();
    const wrapper = await mountCard(1, router);

    await wrapper.find(".r-gc__check").trigger("click");
    await flushPromises();

    expect(selection.ids).toEqual([2, 1]);
  });

  it("is a plain link with a decorative checkbox", async () => {
    const wrapper = await mountCard(1, makeRouter());
    const card = wrapper.find(".r-gc");

    expect(card.attributes("role")).toBeUndefined();
    expect(card.attributes("aria-pressed")).toBeUndefined();
    expect(wrapper.find(".r-gc__check input").exists()).toBe(false);
  });

  it("selects on Space, even before anything is selected", async () => {
    const wrapper = await mountCard(1, makeRouter());

    await wrapper.find(".r-gc").trigger("keydown", { key: " " });

    expect(storeGallerySelection().ids).toEqual([1]);
  });

  it("leaves Space on its own buttons to them", async () => {
    const wrapper = await mountCard(1, makeRouter());
    const card = wrapper.find(".r-gc");
    const button = card.find("button");

    await button.trigger("keydown", { key: " " });

    expect(storeGallerySelection().ids).toEqual([]);
  });

  it("consumes a modifier click on the checkbox", async () => {
    const router = makeRouter();
    const wrapper = await mountCard(1, router);

    await wrapper.find(".r-gc__check").trigger("click", { ctrlKey: true });
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe("/");
    expect(storeGallerySelection().ids).toEqual([1]);
  });
});

describe("GameCard static", () => {
  it("is a plain button unless the consumer passes selected", () => {
    const plain = mount(GameCard, {
      props: { rom: rom(1), static: true },
      global: { plugins: [makeRouter()] },
    });
    expect(plain.find(".r-gc").attributes("aria-pressed")).toBeUndefined();

    const toggle = mount(GameCard, {
      props: { rom: rom(1), static: true, selected: false },
      global: { plugins: [makeRouter()] },
    });
    expect(toggle.find(".r-gc").attributes("aria-pressed")).toBe("false");
  });
});
