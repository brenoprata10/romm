import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { romFixture } from "@/utils/rom.fixtures";
import GameActionButton from "./GameActionButton.vue";

const play = vi.fn();
const playDownloadedLocally = vi.fn();
const retroarchLaunchPending = { value: false };
const openInSteam = vi.fn();
const openInFlashpoint = vi.fn();
const openDownloadDirectory = vi.fn();
const needsLaunchConfirm = { value: false };
const desktop = vi.hoisted(() => ({ value: false }));
const retroarchSupported = vi.hoisted(() => ({ value: true }));
const nativeDownloadState = vi.hoisted(() => ({
  localFiles: {} as Record<string, boolean>,
  downloads: {} as Record<
    string,
    {
      id: string;
      event: "waiting" | "started" | "progress" | "finished";
      rom: ReturnType<typeof romFixture>;
      downloaded: number;
      progress: number;
      speed: number;
    }
  >,
  checkLocalFile: vi.fn(),
  cancelDownload: vi.fn(() => Promise.resolve()),
}));

vi.mock("vue-i18n");
vi.mock("@/services/desktopServer", () => ({
  getRommProxyUrl: (path: string) => path,
  isRommateDesktop: () => desktop.value,
}));
vi.mock("@/services/retroarch", () => ({
  canPlayWithRetroArch: () => retroarchSupported.value,
}));
vi.mock("@/stores/nativeDownloads", () => ({
  useNativeDownloadsStore: () => nativeDownloadState,
}));

vi.mock("@/composables/useBreakpoint", () => ({
  useBreakpoint: () => ({ smAndDown: ref(false) }),
}));

vi.mock("@/composables/useGameActions", () => ({
  GAME_ACTIONS_KEY: Symbol("game-actions"),
  useGameActions: () => ({
    play,
    playDownloadedLocally,
    openDownloadDirectory,
    canInstallLocally: {
      get value() {
        return desktop.value && retroarchSupported.value;
      },
    },
    retroarchLaunchPending,
    openInSteam,
    openInFlashpoint,
    needsLaunchConfirm,
    playPath: (player: string) =>
      player === "stream" ? "/rom/1/stream" : "/rom/1/ejs",
    streamActionLabel: { value: "rom.stream" },
    isFavorited: { value: false },
    currentStatusKey: { value: null },
  }),
}));

type Props = InstanceType<typeof GameActionButton>["$props"];

function mountBtn(props: Partial<Props> = {}) {
  return mount(GameActionButton, {
    props: { rom: romFixture({ id: 1 }), action: "play", ...props },
    global: {
      stubs: {
        RIcon: true,
        RTooltip: true,
      },
    },
  });
}

// Dispatches a real click and reports whether the component prevented it,
// then prevents it anyway so jsdom never tries to follow the href.
function click(el: Element, init: MouseEventInit = {}): boolean {
  let prevented = false;
  el.addEventListener(
    "click",
    (e) => {
      prevented = e.defaultPrevented;
      e.preventDefault();
    },
    { once: true },
  );
  el.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, ...init }),
  );
  return prevented;
}

beforeEach(() => {
  needsLaunchConfirm.value = false;
  desktop.value = false;
  retroarchSupported.value = true;
  nativeDownloadState.localFiles = {};
  nativeDownloadState.downloads = {};
  nativeDownloadState.checkLocalFile.mockReset();
  nativeDownloadState.cancelDownload.mockReset().mockResolvedValue();
  openDownloadDirectory.mockReset();
  playDownloadedLocally.mockReset();
  retroarchLaunchPending.value = false;
});

describe("GameActionButton: launch links", () => {
  it("stays a button unless asked to link", () => {
    const wrapper = mountBtn();

    expect(wrapper.find("button.r-game-btn").exists()).toBe(true);
    expect(wrapper.find("a").exists()).toBe(false);
  });

  it("links play and stream to their player documents", () => {
    const playLink = mountBtn({ link: true }).get("a.r-game-btn");
    const streamLink = mountBtn({ link: true, action: "stream" }).get(
      "a.r-game-btn",
    );

    expect(playLink.attributes("href")).toBe("/rom/1/ejs");
    expect(playLink.attributes("type")).toBeUndefined();
    expect(streamLink.attributes("href")).toBe("/rom/1/stream");
  });

  it("launches in place on a plain click", () => {
    const wrapper = mountBtn({ link: true });

    expect(click(wrapper.get("a").element)).toBe(true);
    expect(play).toHaveBeenCalledWith("local");
  });

  it("leaves a modified click to the browser so the player opens elsewhere", () => {
    const wrapper = mountBtn({ link: true, action: "stream" });

    expect(click(wrapper.get("a").element, { ctrlKey: true })).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });

  it("leaves a non-primary click to the browser too", () => {
    const wrapper = mountBtn({ link: true });

    expect(click(wrapper.get("a").element, { button: 1 })).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });

  it("keeps a shelved game's launch as a button so it always confirms", () => {
    needsLaunchConfirm.value = true;
    const wrapper = mountBtn({ link: true });

    expect(wrapper.find("a").exists()).toBe(false);
    click(wrapper.get("button.r-game-btn").element, { ctrlKey: true });
    expect(play).toHaveBeenCalledWith("local");
  });

  it.each([
    ["steam", "rom.open-in-steam", "steam.png", openInSteam],
    [
      "flashpoint",
      "rom.open-in-flashpoint",
      "flashpoint.png",
      openInFlashpoint,
    ],
  ] as const)(
    "opens %s through the composable from a labelled logo button",
    (action, label, logo, open) => {
      const wrapper = mountBtn({ link: true, action });
      const btn = wrapper.get("button.r-game-btn");

      expect(btn.attributes("aria-label")).toBe(label);
      expect(btn.get("img").attributes("src")).toContain(logo);
      click(btn.element);
      expect(open).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps the other actions as buttons even when asked to link", () => {
    const wrapper = mountBtn({ link: true, action: "download" });

    expect(wrapper.find("button.r-game-btn").exists()).toBe(true);
    expect(wrapper.find("a").exists()).toBe(false);
  });

  it("labels a playable desktop ROM Install", () => {
    desktop.value = true;
    const wrapper = mountBtn({
      action: "download",
      withLabel: true,
      variant: "emphasized",
    });

    expect(wrapper.get("button.r-game-btn").attributes("aria-label")).toBe(
      "rom.install",
    );
    expect(wrapper.get(".r-game-btn__label").text()).toBe("rom.install");
    expect(wrapper.get("button.r-game-btn").classes()).toContain(
      "r-game-btn--emphasized",
    );
  });

  it("keeps the standard Download action when the platform cannot be played", () => {
    desktop.value = true;
    retroarchSupported.value = false;
    const wrapper = mountBtn({
      action: "download",
      withLabel: true,
    });

    expect(wrapper.get("button.r-game-btn").attributes("aria-label")).toBe(
      "rom.download",
    );
    expect(wrapper.get(".r-game-btn__label").text()).toBe("rom.download");
  });

  it("replaces Download with byte progress and cancels the active download", async () => {
    desktop.value = true;
    nativeDownloadState.downloads["/Game"] = {
      id: "download-1",
      event: "progress",
      rom: romFixture({ id: 1, fs_size_bytes: 1024 }),
      downloaded: 512,
      progress: 50,
      speed: 1,
    };
    const wrapper = mountBtn({
      action: "download",
      rom: romFixture({ id: 1, fs_size_bytes: 1024 }),
      downloadProgressWidth: "15rem",
    });

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true);
    expect(wrapper.get(".r-download-action__amount").text()).toBe(
      "512 B / 1 KB",
    );
    expect(wrapper.get(".r-download-action").attributes("style")).toContain(
      "--download-action-width: 15rem",
    );
    const cancel = wrapper.get(".r-download-action__cancel");
    expect(cancel.attributes("disabled")).toBeUndefined();
    expect(cancel.attributes("aria-label")).toBe("common.cancel");
    await cancel.trigger("click");
    expect(nativeDownloadState.cancelDownload).toHaveBeenCalledWith(
      "download-1",
    );
  });

  it("shows an icon-only RetroArch play action with a descriptive tooltip", () => {
    desktop.value = true;
    nativeDownloadState.localFiles["/Game"] = true;
    const wrapper = mountBtn({
      action: "download",
      withLabel: true,
      retroArchIconOnly: true,
    });
    const button = wrapper.get("button.r-game-btn");

    expect(button.attributes("aria-label")).toBe("play.play-with-retroarch");
    expect(button.get("img").attributes("src")).toBe("/assets/retroarch.svg");
    expect(button.find(".r-game-btn__label").exists()).toBe(false);
    expect(wrapper.get("r-tooltip-stub").attributes("text")).toBe(
      "play.play-with-retroarch",
    );
    click(button.element);
    expect(playDownloadedLocally).toHaveBeenCalledOnce();
  });

  it("shows the RetroArch label when icon-only mode is disabled", () => {
    desktop.value = true;
    nativeDownloadState.localFiles["/Game"] = true;
    const wrapper = mountBtn({ action: "download", withLabel: true });

    expect(wrapper.get(".r-game-btn__label").text()).toBe(
      "play.play-with-retroarch",
    );
  });

  it("disables local RetroArch play while another game is launching", () => {
    desktop.value = true;
    nativeDownloadState.localFiles["/Game"] = true;
    retroarchLaunchPending.value = true;
    const wrapper = mountBtn({ action: "download" });

    expect(
      (wrapper.get("button.r-game-btn").element as HTMLButtonElement).disabled,
    ).toBe(true);
    click(wrapper.get("button.r-game-btn").element);
    expect(playDownloadedLocally).not.toHaveBeenCalled();
  });

  it("shows the local action instead of progress for a completed download", () => {
    desktop.value = true;
    nativeDownloadState.localFiles["/Game"] = true;
    nativeDownloadState.downloads["/Game"] = {
      id: "download-1",
      event: "finished",
      rom: romFixture({ id: 1, fs_size_bytes: 1024 }),
      downloaded: 1024,
      progress: 100,
      speed: 0,
    };
    const wrapper = mountBtn({
      action: "download",
      rom: romFixture({ id: 1, fs_size_bytes: 1024 }),
    });

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.get("button.r-game-btn").attributes("aria-label")).toBe(
      "play.play-with-retroarch",
    );
  });

  it("opens the downloaded ROM's folder when the platform is unsupported", () => {
    desktop.value = true;
    retroarchSupported.value = false;
    nativeDownloadState.localFiles["/Game"] = true;
    const wrapper = mountBtn({
      action: "download",
      withLabel: true,
      variant: "emphasized",
    });
    const button = wrapper.get("button.r-game-btn");

    expect(button.attributes("aria-label")).toBe("rom.open-folder-location");
    expect(button.get(".r-game-btn__label").text()).toBe(
      "rom.open-folder-location",
    );
    expect(button.classes()).toContain("r-game-btn--emphasized");
    click(button.element);
    expect(openDownloadDirectory).toHaveBeenCalledOnce();
  });

  it("checks the local file when the desktop download action mounts", () => {
    desktop.value = true;

    mountBtn({ action: "download" });

    expect(nativeDownloadState.checkLocalFile).toHaveBeenCalledOnce();
  });
});

describe("GameActionButton: directory action", () => {
  it("opens the download directory", () => {
    const wrapper = mountBtn({ action: "open-directory" });

    click(wrapper.get("button.r-game-btn").element);

    expect(openDownloadDirectory).toHaveBeenCalledOnce();
  });
});
