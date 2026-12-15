import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import DownloadProgressAction from "./DownloadProgressAction.vue";

function mountProgress(
  overrides: Partial<InstanceType<typeof DownloadProgressAction>["$props"]> = {},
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
    global: { stubs: { RIcon: true } },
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
    expect(meter.attributes("aria-valuetext")).toBe(
      "37%, 623 MB of 1.35 GB",
    );
    const action = wrapper.get(".r-download-action");
    expect(action.attributes("style")).toContain("--download-progress: 37%");
    expect(action.attributes("style")).toContain("--download-action-width: 104px");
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
    expect(
      wrapper.get(".r-download-action__fill").classes(),
    ).toContain("r-download-action__fill--indeterminate");
  });

  it("keeps the integrated cancel action disabled until cancellation is implemented", () => {
    const cancel = mountProgress().get(".r-download-action__cancel");

    expect(cancel.attributes()).toHaveProperty("disabled");
    expect(cancel.attributes("aria-label")).toBe("Cancel");
  });

  it("only fades in the red cancel state while hovering the X container", async () => {
    const wrapper = mountProgress();
    const overlay = wrapper.get(".r-download-action__cancel-overlay");

    expect(
      overlay.classes(),
    ).not.toContain("r-download-action__cancel-overlay--visible");
    await wrapper.get(".r-download-action__meter").trigger("mouseenter");
    expect(
      overlay.classes(),
    ).not.toContain("r-download-action__cancel-overlay--visible");

    await wrapper.get(".r-download-action__cancel-zone").trigger("mouseenter");
    expect(overlay.classes()).toContain(
      "r-download-action__cancel-overlay--visible",
    );
    await wrapper.get(".r-download-action__cancel-zone").trigger("mouseleave");
    expect(
      overlay.classes(),
    ).not.toContain("r-download-action__cancel-overlay--visible");
  });
});
