import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { h, onMounted } from "vue";
import ConfirmDialog from "@/components/shared/ConfirmDialog.vue";
import GameActionButton from "@/components/GameActions/GameActionButton.vue";
import { useConfirm } from "@/composables/useConfirm";
import { RButton } from "@/lib";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import { CONTRAST_TODO_PARAMETERS } from "@/utils/storyA11y";

const meta = {
  title: "Game Details/Local Download Confirmation",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const confirmation = {
  title: "Delete local file?",
  body: "This will delete the downloaded file from this device. The copy on your RomM server will not be affected.",
  confirmText: "Delete local file",
  tone: "danger" as const,
};

export const ConfirmationModal: Story = {
  name: "Confirmation modal",
  parameters: CONTRAST_TODO_PARAMETERS,
  render: () => ({
    setup() {
      const confirm = useConfirm();
      onMounted(() => void confirm(confirmation));
      return () => h(ConfirmDialog);
    },
  }),
};

export const TrashButtonBetweenActions: Story = {
  name: "Trash button between Play and Copy link",
  render: () => ({
    components: { ConfirmDialog, GameActionButton, RButton },
    setup() {
      const rom = romFixture({
        platform_slug: "snes",
        platform_fs_slug: "Nintendo Entertainment System",
        platform_display_name: "Super Nintendo",
        fs_name: "Super Mario World.sfc",
        fs_size_bytes: 512_000,
        has_file_on_disk: true,
        rom_user: romUserFixture({ now_playing: true, backlogged: true }),
      });
      const confirm = useConfirm();
      const requestDelete = () => {
        void confirm(confirmation);
      };

      return { rom, requestDelete };
    },
    template: `
      <div style="
        box-sizing: border-box;
        display: flex;
        min-height: 100px;
        width: 100%;
        align-items: center;
        justify-content: flex-start;
        flex-wrap: wrap;
        padding: 22px;
        gap: 10px;
        background:
          linear-gradient(110deg, #281f18, #302013 56%, #1e1720);
      ">
        <RButton
          size="large"
          variant="flat"
          rounded
          prepend-icon="mdi-play"
          style="
            height: 44px;
            padding: 0 24px;
            border: 1px solid var(--r-color-overlay-emphasis-bg);
            background: var(--r-color-overlay-emphasis-bg);
            color: var(--r-color-overlay-emphasis-fg);
            font-weight: var(--r-font-weight-semibold);
          "
        >
          Play
        </RButton>
        <RButton
          size="large"
          variant="flat"
          rounded
          style="
            height: 44px;
            padding: 0 24px;
            border: 1px solid var(--r-color-overlay-emphasis-bg);
            background: var(--r-color-overlay-emphasis-bg);
            color: var(--r-color-overlay-emphasis-fg);
            font-weight: var(--r-font-weight-semibold);
          "
        >
          <template #prepend>
            <img
              src="/assets/retroarch.svg"
              alt=""
              aria-hidden="true"
              style="width: 22px; height: 22px; filter: brightness(0)"
            />
          </template>
          Play on this device
        </RButton>
        <RButton
          size="large"
          variant="outlined"
          color="error"
          surface
          :rounded="true"
          icon="mdi-delete-outline"
          tooltip="Delete local file"
          aria-label="Delete local file"
          style="
            width: 44px;
            height: 44px;
            --r-button-icon-size: 22px;
          "
          @click="requestDelete"
        />
        <GameActionButton
          :rom="rom"
          action="copy-link"
          size="large"
          variant="surface"
        />
        <GameActionButton
          :rom="rom"
          action="favorite"
          size="large"
          variant="surface"
        />
        <GameActionButton
          :rom="rom"
          action="collection"
          size="large"
          variant="surface"
        />
        <GameActionButton
          :rom="rom"
          action="status"
          size="large"
          variant="surface"
        />
        <GameActionButton
          :rom="rom"
          action="more"
          size="large"
          variant="surface"
        />
        <ConfirmDialog />
      </div>
    `,
  }),
};
