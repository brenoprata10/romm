import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, nextTick, ref } from "vue";
import {
  createMemoryHistory,
  createRouter,
  createWebHistory,
} from "vue-router";
import AppNav from "./AppNav.vue";

vi.mock("vue-i18n");

vi.mock("@/composables/useNavDestinations", () => ({
  useNavDestinations: () => ({
    destinations: computed(() => []),
    activeId: computed(() => "home"),
  }),
}));

vi.mock("@/composables/useBreakpoint", () => ({
  useBreakpoint: () => ({ smAndDown: ref(false) }),
}));

vi.mock("@/islands/conversion/components/ConvertingIndicator.vue", () => ({
  default: { template: "<div />" },
}));
vi.mock("@/components/AppShell/ScanningIndicator.vue", () => ({
  default: { template: "<div />" },
}));
vi.mock("@/components/AppShell/InstalledGamesScanningIndicator.vue", () => ({
  default: { template: "<div />" },
}));
vi.mock("@/components/AppShell/UserMenu.vue", () => ({
  default: { template: "<div />" },
}));
vi.mock("@/islands/music/components/NowPlayingPill.vue", () => ({
  default: { template: "<div />" },
}));

const NavigationControlsStub = defineComponent({
  props: {
    canGoBack: Boolean,
    canGoForward: Boolean,
  },
  emits: ["back", "forward", "reload"],
  template: `
    <div data-testid="navigation-controls">
      <button aria-label="Back" :disabled="!canGoBack" @click="$emit('back')" />
      <button aria-label="Forward" :disabled="!canGoForward" @click="$emit('forward')" />
      <button aria-label="Reload" @click="$emit('reload')" />
    </div>
  `,
});

const mountedWrappers: ReturnType<typeof mount>[] = [];
const mountedRouters: ReturnType<typeof createRouter>[] = [];

function scrollWindowTo(y: number) {
  document.documentElement.scrollTop = y;
  window.dispatchEvent(new Event("scroll"));
}

function mountNav(
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/:pathMatch(.*)*", component: { template: "<div />" } },
    ],
  }),
) {
  mountedRouters.push(router);
  const wrapper = mount(AppNav, {
    global: {
      plugins: [router],
      stubs: {
        RouterLink: true,
        RImage: true,
        RSegmentedControl: true,
        NavigationControls: NavigationControlsStub,
      },
    },
  });
  mountedWrappers.push(wrapper);
  return { wrapper, router };
}

const SCROLLED = "r-nav-bar--scrolled";

describe("AppNav glass", () => {
  afterEach(() => {
    document.documentElement.scrollTop = 0;
    mountedWrappers.splice(0).forEach((wrapper) => wrapper.unmount());
    mountedRouters
      .splice(0)
      .forEach((router) => router.options.history.destroy());
  });

  it("turns to glass once the window scrolls past the threshold", async () => {
    const { wrapper } = mountNav();
    expect(wrapper.classes()).not.toContain(SCROLLED);

    scrollWindowTo(40);
    await nextTick();
    expect(wrapper.classes()).toContain(SCROLLED);

    scrollWindowTo(0);
    await nextTick();
    expect(wrapper.classes()).not.toContain(SCROLLED);
  });

  it("stays clear at a scroll within the threshold", async () => {
    const { wrapper } = mountNav();

    scrollWindowTo(2);
    await nextTick();

    expect(wrapper.classes()).not.toContain(SCROLLED);
  });

  it("starts as glass when mounted on an already-scrolled page", async () => {
    document.documentElement.scrollTop = 40;
    const { wrapper } = mountNav();
    await nextTick();

    expect(wrapper.classes()).toContain(SCROLLED);
  });

  it("tracks available back and forward navigation", async () => {
    window.history.replaceState(null, "", "/");
    const router = createRouter({
      history: createWebHistory(),
      routes: [
        { path: "/", component: { template: "<div />" } },
        { path: "/platforms", component: { template: "<div />" } },
      ],
    });
    const { wrapper } = mountNav(router);
    await router.isReady();
    const backButton = wrapper.get('button[aria-label="Back"]');
    const forwardButton = wrapper.get('button[aria-label="Forward"]');

    expect(backButton.attributes("disabled")).toBeDefined();
    expect(forwardButton.attributes("disabled")).toBeDefined();

    await router.push("/platforms");
    await nextTick();
    expect(backButton.attributes("disabled")).toBeUndefined();
    expect(forwardButton.attributes("disabled")).toBeDefined();

    await backButton.trigger("click");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/"));
    await nextTick();
    expect(backButton.attributes("disabled")).toBeDefined();
    expect(forwardButton.attributes("disabled")).toBeUndefined();

    await forwardButton.trigger("click");
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe("/platforms"),
    );
    await nextTick();
    expect(backButton.attributes("disabled")).toBeUndefined();
    expect(forwardButton.attributes("disabled")).toBeDefined();
  });
});
