import type { Meta, StoryObj } from "@storybook/vue3-vite";
import UpdateProgressScreen from "./UpdateProgressScreen.vue";

const meta: Meta<typeof UpdateProgressScreen> = {
  title: "Player/UpdateProgressScreen",
  component: UpdateProgressScreen,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    progress: {
      control: { type: "range", min: 0, max: 100, step: 1 },
    },
    phase: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof UpdateProgressScreen>;

export const Downloading: Story = {
  args: {
    progress: 86,
    phase: "Downloading update",
  },
};

export const Installing: Story = {
  args: {
    progress: 100,
    phase: "Installing update",
  },
};

export const UnknownDownloadSize: Story = {
  args: {
    progress: null,
    phase: "Downloading update",
  },
};
