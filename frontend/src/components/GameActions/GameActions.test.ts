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
  localDownloadDeletePending: { value: false },
  deleteLocalDownload: vi.fn(),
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
          props: ["label"],
          template: '<button class="metric-menu-stub">{{ label }}</button>',
        },
        RButton: {
          emits: ["click"],
          template:
            '<button class="delete-local-stub" v-bind="$attrs" @click="$emit(\'click\')" />',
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
    actions.deleteLocalDownload.mockReset();
  });

  it("hides local deletion when there is no downloaded local file", () => {
    actions.canInstallLocally.value = false;
    actions.canDeleteLocalDownload.value = false;

    expect(mountActions().find(".game-actions__delete-local").exists()).toBe(
      false,
    );
  });

  it("shows local deletion beside the local file action when downloaded", async () => {
    actions.canInstallLocally.value = false;
    const wrapper = mountActions();
    expect(wrapper.find(".game-actions__delete-local").exists()).toBe(false);

    actions.canDeleteLocalDownload.value = true;
    const downloadedWrapper = mountActions();
    const button = downloadedWrapper.get(".game-actions__delete-local");
    const nativePlayButton = downloadedWrapper.get(
      'game-action-button-stub[action="download"]',
    );

    expect(button.attributes("aria-label")).toBe("rom.local-file-delete");
    expect(nativePlayButton.element.nextElementSibling).toBe(button.element);
    await button.trigger("click");
    expect(actions.deleteLocalDownload).toHaveBeenCalledOnce();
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
    expect(wrapper.find('game-action-button-stub[action="play"]').exists()).toBe(
      false,
    );
    expect(
      wrapper.find('game-action-button-stub[action="download"]').exists(),
    ).toBe(false);
    actions.canOpenRomDirectory.value = false;
    actions.canPlayLocally.value = true;
    actions.canShowDownloadAction.value = true;
  });
});
