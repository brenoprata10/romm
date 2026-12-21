import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import GameActions from "./GameActions.vue";

const actions = vi.hoisted(() => ({
  canPlayLocally: { value: true },
  canPlayStream: { value: false },
  canJoinStream: { value: false },
  canPlay: { value: true },
  canDownload: { value: true },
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
  it("shows the red local-delete action only when the file is downloaded", async () => {
    const wrapper = mountActions();
    expect(wrapper.find(".game-actions__delete-local").exists()).toBe(false);

    actions.canDeleteLocalDownload.value = true;
    const downloadedWrapper = mountActions();
    const button = downloadedWrapper.get(".game-actions__delete-local");

    expect(button.attributes("aria-label")).toBe("rom.local-file-delete");
    await button.trigger("click");
    expect(actions.deleteLocalDownload).toHaveBeenCalledOnce();
  });
});
