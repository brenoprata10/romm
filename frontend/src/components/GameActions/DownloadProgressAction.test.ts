import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { RTooltip } from "@/lib";
import DownloadProgressAction from "./DownloadProgressAction.vue";

function mountProgress(
  overrides: Partial<
    InstanceType<typeof DownloadProgressAction>["$props"]
  > = {},
  attrs: Record<string, unknown> = {},
) {
  return mount(DownloadProgressAction, {
    props: {
      progress: 37,
      downloaded: 623 * 1024 ** 2,
      total: 1_450_000_000,
      label: "Download",
      cancelLabel: "Cancel",
      ...overrides,
    },
    attrs,
    global: { stubs: { RIcon: true, RTooltip: true } },
  });
}

describe("DownloadProgressAction", () => {
  it("uses the 15rem default progress width", () => {
    expect(
      mountProgress().get(".r-download-action").attributes("style"),
    ).toContain("--download-action-width: 15rem");
  });

  it("fills by percent while showing downloaded and total sizes", () => {
    const wrapper = mountProgress({ width: 104 });
    const meter = wrapper.get('[role="progressbar"]');

    expect(meter.attributes("aria-valuenow")).toBe("37");
    expect(meter.attributes("aria-valuetext")).toBe("37%, 623 MB of 1.35 GB");
    const action = wrapper.get(".r-download-action");
    expect(action.attributes("style")).toContain("--download-progress: 37%");
    expect(action.attributes("style")).toContain(
      "--download-action-width: 104px",
    );
    expect(meter.find(".r-download-action__sheen").exists()).toBe(true);
    expect(
      wrapper.get(".r-download-action__fill").find(".r-download-action__sheen").exists(),
    ).toBe(false);
    expect(wrapper.get(".r-download-action__amount").text()).toBe(
      "623 MB / 1.35 GB",
    );
  });

  it("shows an indeterminate fill until the first progress event", () => {
    const wrapper = mountProgress({
      downloaded: 0,
      progress: 0,
      indeterminate: true,
    });
    const meter = wrapper.get('[role="progressbar"]');

    expect(meter.attributes("aria-valuenow")).toBeUndefined();
    expect(meter.attributes("aria-busy")).toBe("true");
    const fill = wrapper.get(".r-download-action__fill");
    expect(fill.classes()).toContain(
      "r-download-action__fill--indeterminate",
    );
    expect(fill.find(".r-download-action__sheen").exists()).toBe(false);
    expect(wrapper.get(".r-download-action__sheen").element.parentElement).toBe(
      meter.element,
    );
  });

  it("cancels without bubbling the click to card navigation", async () => {
    const parentClick = vi.fn();
    const wrapper = mountProgress({}, { onClick: parentClick });
    const cancel = wrapper.get(".r-download-action__cancel");

    expect(cancel.attributes("disabled")).toBeUndefined();
    expect(cancel.attributes("aria-label")).toBe("Cancel");
    expect(wrapper.findComponent(RTooltip).props("text")).toBe(
      "Cancel Download",
    );
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    cancel.element.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(wrapper.emitted("cancel")).toHaveLength(1);
    expect(parentClick).not.toHaveBeenCalled();
  });
});
