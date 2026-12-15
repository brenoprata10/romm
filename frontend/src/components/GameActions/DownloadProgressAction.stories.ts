import type { Meta, StoryObj } from "@storybook/vue3";
import DownloadProgressAction from "./DownloadProgressAction.vue";

const meta = {
  title: "Game Actions/Download Progress Action",
  component: DownloadProgressAction,
  tags: ["autodocs"],
  args: {
    progress: 42,
    downloaded: 623 * 1024 ** 2,
    total: 1_450_000_000,
    label: "Download",
    cancelLabel: "Cancel",
    indeterminate: false,
    size: "large",
    width: 200,
  },
  argTypes: {
    progress: { control: { type: "range", min: 0, max: 100, step: 1 } },
    indeterminate: { control: "boolean" },
    size: { control: "inline-radio", options: ["small", "default", "large"] },
    width: { control: { type: "range", min: 88, max: 220, step: 1 } },
  },
} satisfies Meta<typeof DownloadProgressAction>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {};

export const Starting: Story = {
  args: {
    progress: 0,
    downloaded: 0,
    indeterminate: true,
  },
};
