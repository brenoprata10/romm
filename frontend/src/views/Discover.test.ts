import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import type { SimpleRom } from "@/stores/roms";
import { romFixture } from "@/utils/rom.fixtures";
import storeAuth from "@/stores/auth";
import Discover from "./Discover.vue";

const { getRandomSuggestionSection, observerState, desktopState } =
  vi.hoisted(() => ({
    getRandomSuggestionSection: vi.fn(),
    observerState: {
      callback: null as IntersectionObserverCallback | null,
      sentinelTop: 2000,
    },
    desktopState: { value: true },
  }));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock("@/services/desktopServer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/desktopServer")>()),
  isRommateDesktop: () => desktopState.value,
  getRommTarget: () => null,
}));

vi.mock("@/services/suggestionSections", () => ({
  getRandomSuggestionSection,
}));

vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useIntersectionObserver: (
    _target: unknown,
    callback: IntersectionObserverCallback,
  ) => {
    observerState.callback = callback;
    return { isSupported: ref(true), stop: vi.fn() };
  },
}));

vi.mock("@/composables/useWebpSupport", () => ({
  useWebpSupport: () => ({ supportsWebp: false }),
}));

vi.mock("@/lib", () => ({
  RIcon: defineComponent({
    props: {
      icon: { type: String, required: true },
      color: { type: String, default: undefined },
    },
    template: '<i :data-icon="icon" :data-color="color" />',
  }),
}));

vi.mock("@/components/shared/PlatformIcon.vue", () => ({
  default: defineComponent({
    props: { slug: { type: String, default: undefined } },
    template: '<i data-test="platform-icon" :data-slug="slug" />',
  }),
}));

vi.mock("@/components/shared/PageHeader.vue", () => ({
  default: defineComponent({
    props: { title: { type: String, required: true } },
    template: "<h1>{{ title }}</h1>",
  }),
}));

vi.mock("@/components/shared/CardRow.vue", () => ({
  default: defineComponent({
    props: {
      title: { type: String, default: "" },
      count: { type: Number, default: undefined },
    },
    template:
      '<section><h2>{{ title }}</h2><span data-test="count">{{ count }}</span><slot name="icon" /><slot /></section>',
  }),
}));

vi.mock("@/components/GameCard", () => ({
  GameCard: defineComponent({
    props: { rom: { type: Object, required: true } },
    template: '<article data-test="game">{{ rom.name }}</article>',
  }),
}));

function rom(id: number): SimpleRom {
  return romFixture({ id, name: `Game ${id}` });
}

function intersect(isIntersecting = true) {
  observerState.callback?.(
    [{ isIntersecting } as IntersectionObserverEntry],
    {} as IntersectionObserver,
  );
}

function mountDiscover() {
  return mount(Discover);
}

describe("Discover", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    storeAuth().setCurrentUser({ id: 7 } as never);
    desktopState.value = true;
    observerState.callback = null;
    observerState.sentinelTop = 2000;
    getRandomSuggestionSection.mockReset();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, observerState.sentinelTop, 1, 1),
    );
  });

  it("loads sections only when the trailing sentinel intersects", async () => {
    getRandomSuggestionSection.mockResolvedValue({
      title: "Favorites",
      kind: "favorite",
      items: [rom(1), rom(2)],
    });

    const wrapper = mountDiscover();
    await flushPromises();
    expect(getRandomSuggestionSection).not.toHaveBeenCalled();

    intersect();
    await flushPromises();

    expect(getRandomSuggestionSection).toHaveBeenCalledOnce();
    expect(getRandomSuggestionSection).toHaveBeenCalledWith([]);
    expect(wrapper.find("h2").text()).toBe("Favorites");
    expect(wrapper.findAll("[data-test=game]")).toHaveLength(2);
  });

  it("renders the platform icon using the section slug", async () => {
    getRandomSuggestionSection.mockResolvedValue({
      title: "Nintendo 64",
      kind: "platform",
      slug: "nintendo-64",
      isUnidentified: false,
      items: [],
    });

    const wrapper = mountDiscover();
    await flushPromises();
    intersect();
    await flushPromises();

    expect(wrapper.find('[data-test="platform-icon"]').attributes("data-slug"))
      .toBe("nintendo-64");
  });

  it("renders RetroAchievements sections with the RA progress row", async () => {
    getRandomSuggestionSection.mockResolvedValue({
      title: "RetroAchievements Supported",
      kind: "retroachievements",
      items: [rom(9)],
    });

    const wrapper = mountDiscover();
    await flushPromises();
    intersect();
    await flushPromises();

    expect(wrapper.find(".r-discover__ra-logo").attributes("src")).toBe(
      "/assets/scrappers/ra.png",
    );
    expect(wrapper.find(".r-discover-ra-game").exists()).toBe(true);
    expect(wrapper.find('[data-test="game"]').text()).toBe("Game 9");
  });

  it("retries after a failed request and passes the preceding section kind", async () => {
    getRandomSuggestionSection
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce({ title: "By genre", kind: "genre", items: [] })
      .mockResolvedValueOnce({ title: "By company", kind: "company", items: [] });

    mountDiscover();
    intersect();
    await flushPromises();
    intersect(false);
    intersect();
    await flushPromises();
    intersect(false);
    intersect();
    await flushPromises();

    expect(getRandomSuggestionSection.mock.calls).toEqual([
      [[]],
      [[]],
      [["genre"]],
    ]);
  });

  it("keeps filling while the sentinel stays inside the prefetch margin", async () => {
    getRandomSuggestionSection
      .mockResolvedValueOnce({ title: "Hasheous Verified", kind: "verified", items: [] })
      .mockResolvedValueOnce({ title: "Suggested", kind: "genre", items: [] });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () =>
        new DOMRect(
          0,
          window.innerHeight +
            (getRandomSuggestionSection.mock.calls.length <= 1 ? 300 : 500),
          1,
          1,
        ),
    );
    mountDiscover();

    intersect();
    await flushPromises();

    expect(getRandomSuggestionSection).toHaveBeenCalledTimes(2);
    expect(getRandomSuggestionSection).toHaveBeenNthCalledWith(2, ["verified"]);
  });

  it("stops after 20 sections and shows the end message", async () => {
    getRandomSuggestionSection.mockImplementation(async () => ({
      title: `Section ${getRandomSuggestionSection.mock.calls.length}`,
      kind: "genre",
      items: [rom(getRandomSuggestionSection.mock.calls.length + 1)],
    }));
    const wrapper = mountDiscover();
    observerState.sentinelTop = 0;

    intersect();
    await flushPromises();

    expect(getRandomSuggestionSection).toHaveBeenCalledTimes(20);
    expect(wrapper.findAll("section")).toHaveLength(20);
    expect(wrapper.text()).toContain("home.suggestions-finished");
    expect(
      wrapper.find('i[data-icon="mdi-check-circle-outline"]').attributes("data-color"),
    ).toBe("success");
    expect(wrapper.find(".r-discover__sentinel").exists()).toBe(false);

    intersect();
    await flushPromises();
    expect(getRandomSuggestionSection).toHaveBeenCalledTimes(20);
  });

  it("does not render a feed or request sections outside desktop", async () => {
    desktopState.value = false;
    const wrapper = mountDiscover();

    intersect();
    await flushPromises();

    expect(wrapper.find(".r-discover__sentinel").exists()).toBe(false);
    expect(getRandomSuggestionSection).not.toHaveBeenCalled();
  });
});
