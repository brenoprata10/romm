import type { Meta, StoryObj } from "@storybook/vue3";
import { expect, within } from "storybook/test";
import { h } from "vue";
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

export const NarrowPortraitCover: Story = {
  args: { width: 220 },
  render: (args) => ({
    setup: () => () =>
      h(
        "div",
        {
          "data-testid": "portrait-cover",
          style: { width: "140px" },
        },
        [h(DownloadProgressAction, args)],
      ),
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cover = canvas.getByTestId("portrait-cover");
    const progress = canvas.getByRole("progressbar");

    await expect(progress.getBoundingClientRect().width).toBeLessThanOrEqual(
      cover.getBoundingClientRect().width,
    );
  },
};
