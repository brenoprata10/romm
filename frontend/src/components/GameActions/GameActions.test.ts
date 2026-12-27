import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GameActionButton from "@/components/GameActions/GameActionButton.vue";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import GameActions from "./GameActions.vue";

const actions = vi.hoisted(() => ({
  canPlayLocally: { value: true },
  canPlayStream: { value: false },
  canJoinStream: { value: false },
  canPlay: { value: true },
  canOpenRomDirectory: { value: false },
  canDownload: { value: true },
  canShowDownloadAction: { value: true },
  canInstallLocally: { value: true },
  canDeleteLocalDownload: { value: false },
  canShareQR: { value: false },
  canOpenInFlashpoint: { value: false },
  canOpenInSteam: { value: false },
  setScore: vi.fn(),
}));

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/composables/useBreakpoint", () => ({
  useBreakpoint: () => ({
    smAndDown: { __v_isRef: true, value: false },
  }),
}));
vi.mock("@/composables/useGameActions", () => ({
  useGameActions: () => actions,
}));
vi.mock("@/composables/useGridNav", () => ({ useGridNav: vi.fn() }));

function mountActions() {
  return mount(GameActions, {
    props: {
      rom: romFixture({
        id: 15,
        platform_fs_slug: "n64",
        fs_name: "Banjo-Tooie.z64",
        fs_size_bytes: 1024,
        rom_user: romUserFixture(),
      }),
    },
    global: {
      stubs: {
        GameActionButton: true,
        MetricMenuButton: {
          props: { label: { type: String, default: "" } },
          template: '<button class="metric-menu-stub">{{ label }}</button>',
        },
        RIcon: true,
      },
    },
  });
}

describe("GameActions score metrics", () => {
  it("keeps the completion, rating, and difficulty controls in the row", () => {
    const wrapper = mountActions();

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.findAll(".metric-menu-stub")).toHaveLength(3);
  });
});

describe("GameActions local ROM deletion", () => {
  beforeEach(() => {
    actions.canPlayLocally.value = true;
    actions.canInstallLocally.value = true;
    actions.canDeleteLocalDownload.value = false;
  });

  it("does not render local deletion as a separate action-row button", () => {
    actions.canInstallLocally.value = false;
    actions.canDeleteLocalDownload.value = true;
    const wrapper = mountActions();

    expect(wrapper.find(".game-actions__delete-local").exists()).toBe(false);
    expect(
      wrapper.find('game-action-button-stub[action="more"]').exists(),
    ).toBe(true);
  });

  it("uses an icon-only RetroArch action when Play is available", () => {
    actions.canPlayLocally.value = true;
    const wrapper = mountActions();
    const downloadAction = wrapper
      .findAllComponents(GameActionButton)
      .find((button) => button.props("action") === "download");

    expect(downloadAction?.props("retroArchIconOnly")).toBe(true);
  });

  it("keeps the RetroArch action labelled when Play is unavailable", () => {
    actions.canPlayLocally.value = false;
    const wrapper = mountActions();
    const downloadAction = wrapper
      .findAllComponents(GameActionButton)
      .find((button) => button.props("action") === "download");

    expect(downloadAction?.props("retroArchIconOnly")).toBe(false);
    actions.canPlayLocally.value = true;
  });
});

describe("GameActions multi-file ROMs", () => {
  it("offers Open directory instead of Play on this device", () => {
    actions.canOpenRomDirectory.value = true;
    actions.canPlayLocally.value = false;
    actions.canShowDownloadAction.value = false;

    const wrapper = mountActions();

    expect(
      wrapper.find('game-action-button-stub[action="open-directory"]').exists(),
    ).toBe(true);
    expect(
      wrapper.find('game-action-button-stub[action="play"]').exists(),
    ).toBe(false);
    expect(
      wrapper.find('game-action-button-stub[action="download"]').exists(),
    ).toBe(false);
    actions.canOpenRomDirectory.value = false;
    actions.canPlayLocally.value = true;
    actions.canShowDownloadAction.value = true;
  });
});
