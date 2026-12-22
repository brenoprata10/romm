import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import NavigationControls from "./NavigationControls.vue";

const meta: Meta<typeof NavigationControls> = {
  title: "AppShell/NavigationControls",
  component: NavigationControls,
  parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj<typeof NavigationControls>;

export const InNavbar: Story = {
  name: "Top-left placement",
  args: {
    canGoBack: true,
    canGoForward: true,
    onBack: fn(),
    onForward: fn(),
    onReload: fn(),
  },
  render: (args) => ({
    components: { NavigationControls },
    setup: () => ({ args }),
    template: `
      <header style="height:64px;display:flex;align-items:center;gap:18px;padding:0 24px;background:var(--r-color-bg)">
        <a href="#" aria-label="RomM home" style="height:32px;display:flex;align-items:center;gap:10px">
          <img src="/assets/isotipo.svg" alt="" style="width:32px;height:32px" />
          <img src="/assets/logotipo.svg" alt="" style="height:22px;width:auto" />
        </a>
        <NavigationControls v-bind="args" @back="args.onBack" @forward="args.onForward" @reload="args.onReload" />
      </header>
    `,
  }),
  play: async ({ canvasElement, args, step }) => {
    const canvas = within(canvasElement);

    await step("Each navigation action is available", async () => {
      await expect(
        canvas.getByRole("group", { name: "Page navigation" }),
      ).toBeVisible();
      await expect(canvas.getByRole("button", { name: "Back" })).toBeEnabled();
      await expect(canvas.getByRole("button", { name: "Forward" })).toBeEnabled();
      await expect(canvas.getByRole("button", { name: "Reload" })).toBeEnabled();
    });

    await step("Buttons emit their matching actions", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Back" }));
      await userEvent.click(canvas.getByRole("button", { name: "Forward" }));
      await userEvent.click(canvas.getByRole("button", { name: "Reload" }));
      await expect(args.onBack).toHaveBeenCalledTimes(1);
      await expect(args.onForward).toHaveBeenCalledTimes(1);
      await expect(args.onReload).toHaveBeenCalledTimes(1);
    });
  },
};

export const UnavailableHistory: Story = {
  name: "No previous or next page",
  args: {
    canGoBack: false,
    canGoForward: false,
  },
  render: (args) => ({
    components: { NavigationControls },
    setup: () => ({ args }),
    template: `<NavigationControls v-bind="args" />`,
  }),
};

export const Light: Story = {
  ...InNavbar,
  globals: { theme: "light" },
};

export const KeyboardFocus: Story = {
  args: { canGoBack: true, canGoForward: true },
  globals: { input: "key" },
  render: (args) => ({
    components: { NavigationControls },
    setup: () => ({ args }),
    template: `<NavigationControls v-bind="args" />`,
  }),
  play: async ({ canvasElement }) => {
    const backButton = within(canvasElement).getByRole("button", {
      name: "Back",
    });
    backButton.focus();
    await expect(backButton).toHaveFocus();
  },
};
