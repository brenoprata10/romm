import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { h, onMounted, ref } from "vue";
import ConfirmDialog from "@/components/shared/ConfirmDialog.vue";
import { useConfirm } from "@/composables/useConfirm";
import { RButton, RMenu, RMenuItem } from "@/lib";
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

export const LocalFileActionInOverflowMenu: Story = {
  name: "Local file action in overflow menu",
  render: () => ({
    components: { ConfirmDialog, RButton, RMenu, RMenuItem },
    setup() {
      const confirm = useConfirm();
      const requestDelete = () => {
        void confirm(confirmation);
      };

      return { menuOpen: ref(true), requestDelete };
    },
    template: `
      <div style="
        box-sizing: border-box;
        display: grid;
        min-height: 360px;
        width: 100%;
        align-items: center;
        justify-items: end;
        padding: 48px;
        background:
          linear-gradient(110deg, #281f18, #302013 56%, #1e1720);
      ">
        <RMenu v-model="menuOpen" location="bottom end" width="260px">
          <template #activator="{ props }">
            <RButton
              v-bind="props"
              icon="mdi-dots-horizontal"
              aria-label="More actions"
            />
          </template>
          <RMenuItem
            label="Uninstall"
            icon="mdi-download-off-outline"
            variant="danger"
            @click="requestDelete"
          />
        </RMenu>
        <ConfirmDialog />
      </div>
    `,
  }),
};
