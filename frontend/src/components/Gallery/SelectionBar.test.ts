import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import storeAuth from "@/stores/auth";
import storeCollections, { type Collection } from "@/stores/collections";
import storeGalleryRoms from "@/stores/galleryRoms";
import storeGallerySelection from "@/stores/gallerySelection";
import type { SimpleRom } from "@/stores/roms";
import { stubResizeObserver } from "@/test-utils/resizeObserver";
import { collectionFixture } from "@/utils/collection.fixtures";
import { romFixture } from "@/utils/rom.fixtures";
import { userFixture } from "@/utils/user.fixtures";
import SelectionBar from "./SelectionBar.vue";
import { selectionBarOutline } from "./selectionBarOutline";

const {
  addRomsToCollection,
  createCollection,
  bulkDownloadRoms,
  confirmLocalDelete,
  deleteLocalRom,
  downloadRom,
  downloadRomsNative,
  getCollections,
  isDesktop,
  localDownloadFiles,
  localDownloadRecords,
  removeRomsFromCollection,
  selectAll,
  snackbarError,
  snackbarInfo,
  snackbarSuccess,
  updateUserRomProps,
} = vi.hoisted(() => ({
  addRomsToCollection: vi.fn(),
  bulkDownloadRoms: vi.fn(),
  confirmLocalDelete: vi.fn(),
  deleteLocalRom: vi.fn(),
  createCollection: vi.fn(),
  downloadRom: vi.fn(),
  downloadRomsNative: vi.fn(),
  getCollections: vi.fn(),
  isDesktop: { value: false },
  localDownloadFiles: {} as Record<string, boolean>,
  localDownloadRecords: {} as Record<
    string,
    { event: "waiting" | "started" | "progress" | "finished" }
  >,
  removeRomsFromCollection: vi.fn(),
  selectAll: vi.fn(),
  snackbarError: vi.fn(),
  snackbarInfo: vi.fn(),
  snackbarSuccess: vi.fn(),
  updateUserRomProps: vi.fn(),
}));

// The whole-result behavior is covered by the composable's own tests;
// here we only assert the bar's wiring to it.
vi.mock("@/composables/useGallerySelectAll", () => ({
  useGallerySelectAll: () => ({
    selectingAll: ref(false),
    allSelected: ref(false),
    selectAll,
  }),
}));

// `t` echoes the key plus its params so a test can assert *which* message was
// shown -- the whole point of the add/remove polarity cases.
vi.mock("vue-i18n");

// Importing the real router also pulls in its lazy auth views, which can still
// be loading when the test environment tears down.
vi.mock("@/plugins/router", () => ({
  default: {},
  ROUTES: {},
  isAuthExemptRoute: () => false,
}));

vi.mock("@/services/api/collection", () => ({
  default: {
    addRomsToCollection,
    createCollection,
    getCollections,
    removeRomsFromCollection,
  },
}));

vi.mock("@/services/api/rom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api/rom")>();
  return {
    default: {
      ...actual.default,
      bulkDownloadRoms,
      downloadRom,
      updateUserRomProps,
    },
  };
});

vi.mock("@/services/desktopServer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/desktopServer")>()),
  isRommateDesktop: () => isDesktop.value,
}));

vi.mock("@/stores/nativeDownloads", () => ({
  useNativeDownloadsStore: () => ({
    downloadRoms: downloadRomsNative,
    deleteLocalRom,
    localFiles: localDownloadFiles,
    downloads: localDownloadRecords,
  }),
}));

vi.mock("@/composables/useConfirm", () => ({
  useConfirm: () => confirmLocalDelete,
}));

vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({
    success: snackbarSuccess,
    error: snackbarError,
    warning: vi.fn(),
    info: snackbarInfo,
  }),
}));

vi.mock("@/composables/useCan", () => ({
  useCan: () => ({ value: true }),
}));

vi.mock("@/composables/useBreakpoint", () => ({
  useBreakpoint: () => ({ xs: ref(false) }),
}));

function rom(id: number): SimpleRom {
  return romFixture({
    id,
    name: `Game ${id}`,
    fs_name: `Game ${id}.sfc`,
    platform_id: 1,
    platform_fs_slug: "snes",
  });
}

function localKey(game: SimpleRom): string {
  return `${game.platform_fs_slug}/${game.fs_name}`;
}

function favorites(romIds: number[]): Collection {
  return collectionFixture({
    id: 7,
    is_favorite: true,
    rom_ids: romIds,
    rom_count: romIds.length,
  });
}

function select(...roms: SimpleRom[]) {
  const selection = storeGallerySelection();
  roms.forEach((r, i) => selection.toggle(r, i));
}

function mountBar(
  props: { hideDownload?: boolean } = {},
  extraStubs: Record<string, unknown> = {},
) {
  return mount(SelectionBar, {
    props,
    global: {
      stubs: {
        teleport: true,
        RToolbar: {
          template:
            "<div><slot name='prepend' /><slot /><slot name='append' /></div>",
        },
        RTooltip: {
          template: "<div><slot name='activator' :props='{}' /></div>",
        },
        RButton: {
          emits: ["click"],
          template: "<button @click=\"$emit('click')\"><slot /></button>",
        },
        RMenu: true,
        RMenuItem: true,
        RIcon: true,
        RDivider: true,
        ...extraStubs,
      },
    },
  });
}

// The heart's label flips with `allFavorited`, so accept either.
function heart(wrapper: VueWrapper) {
  const add = wrapper.find('[aria-label="gallery.selection-favorite"]');
  return add.exists()
    ? add
    : wrapper.get('[aria-label="gallery.selection-unfavorite"]');
}

async function clickHeart(wrapper: VueWrapper) {
  await heart(wrapper).trigger("click");
  await flushPromises();
}

describe("SelectionBar bulk favorite", () => {
  beforeEach(() => {
    storeAuth().setCurrentUser(userFixture());
  });

  it("creates the favourites collection when the instance has none", async () => {
    getCollections.mockResolvedValue({ data: [] });
    createCollection.mockResolvedValue(favorites([]));
    addRomsToCollection.mockResolvedValue({ data: favorites([1, 2]) });
    select(rom(1), rom(2));

    await clickHeart(mountBar());

    expect(createCollection).toHaveBeenCalledTimes(1);
    expect(addRomsToCollection).toHaveBeenCalledWith(7, [1, 2]);
    expect(snackbarSuccess).toHaveBeenCalledWith(
      'gallery.selection-favorite-success:{"n":2}',
    );
    expect(snackbarError).not.toHaveBeenCalled();
  });

  it("reports an add as added, not removed", async () => {
    const collections = storeCollections();
    collections.setCollections([favorites([])]);
    addRomsToCollection.mockResolvedValue({ data: favorites([1, 2]) });
    select(rom(1), rom(2));

    await clickHeart(mountBar());

    expect(addRomsToCollection).toHaveBeenCalledWith(7, [1, 2]);
    expect(snackbarSuccess).toHaveBeenCalledWith(
      'gallery.selection-favorite-success:{"n":2}',
    );
  });

  it("reports a removal as removed, not added", async () => {
    const collections = storeCollections();
    collections.setCollections([favorites([1, 2])]);
    removeRomsFromCollection.mockResolvedValue({ data: favorites([]) });
    select(rom(1), rom(2));

    await clickHeart(mountBar());

    expect(removeRomsFromCollection).toHaveBeenCalledWith(7, [1, 2]);
    expect(snackbarSuccess).toHaveBeenCalledWith(
      'gallery.selection-unfavorite-success:{"n":2}',
    );
  });

  it("adds when only some of the selection is favourited", async () => {
    const collections = storeCollections();
    collections.setCollections([favorites([1])]);
    addRomsToCollection.mockResolvedValue({ data: favorites([1, 2]) });
    select(rom(1), rom(2));

    await clickHeart(mountBar());

    expect(addRomsToCollection).toHaveBeenCalledWith(7, [1, 2]);
    expect(removeRomsFromCollection).not.toHaveBeenCalled();
    expect(snackbarSuccess).toHaveBeenCalledWith(
      'gallery.selection-favorite-success:{"n":2}',
    );
  });

  it("drops the roms from the grid when unfavouriting inside the favourites collection", async () => {
    const collections = storeCollections();
    collections.setCollections([favorites([1, 2])]);
    removeRomsFromCollection.mockResolvedValue({ data: favorites([]) });
    const gallery = storeGalleryRoms();
    gallery.setCurrentCollection(favorites([1, 2]));
    const galleryRemove = vi.spyOn(gallery, "remove").mockImplementation(() => {
      /* the real one refetches the gallery */
    });
    select(rom(1), rom(2));

    await clickHeart(mountBar());

    expect(galleryRemove).toHaveBeenCalledTimes(1);
    expect(galleryRemove.mock.calls[0]![0].map((r) => r.id)).toEqual([1, 2]);
    expect(storeGallerySelection().count).toBe(0);
  });

  it("keeps the roms on screen when unfavouriting from a platform gallery", async () => {
    const collections = storeCollections();
    collections.setCollections([favorites([1, 2])]);
    removeRomsFromCollection.mockResolvedValue({ data: favorites([]) });
    const gallery = storeGalleryRoms();
    const galleryRemove = vi.spyOn(gallery, "remove");
    select(rom(1), rom(2));

    await clickHeart(mountBar());

    expect(removeRomsFromCollection).toHaveBeenCalledWith(7, [1, 2]);
    expect(galleryRemove).not.toHaveBeenCalled();
    expect(storeGallerySelection().count).toBe(2);
  });

  it("surfaces an error when the collection cannot be created", async () => {
    getCollections.mockResolvedValue({ data: [] });
    createCollection.mockRejectedValue(new Error("Forbidden"));
    select(rom(1), rom(2));

    await clickHeart(mountBar());

    expect(addRomsToCollection).not.toHaveBeenCalled();
    expect(snackbarError).toHaveBeenCalledWith(
      "gallery.selection-favorite-fail",
    );
    expect(snackbarSuccess).not.toHaveBeenCalled();
  });

  it("does nothing without a selection", async () => {
    getCollections.mockResolvedValue({ data: [] });

    await clickHeart(mountBar());

    expect(createCollection).not.toHaveBeenCalled();
    expect(addRomsToCollection).not.toHaveBeenCalled();
    expect(snackbarSuccess).not.toHaveBeenCalled();
    expect(snackbarError).not.toHaveBeenCalled();
  });

  it("ignores a second click while the first is still in flight", async () => {
    getCollections.mockResolvedValue({ data: [] });
    createCollection.mockResolvedValue(favorites([]));
    addRomsToCollection.mockResolvedValue({ data: favorites([1, 2]) });
    select(rom(1), rom(2));
    const wrapper = mountBar();

    await heart(wrapper).trigger("click");
    await heart(wrapper).trigger("click");
    await flushPromises();

    expect(createCollection).toHaveBeenCalledTimes(1);
    expect(addRomsToCollection).toHaveBeenCalledTimes(1);
  });
});

describe("SelectionBar download", () => {
  beforeEach(() => {
    isDesktop.value = false;
    bulkDownloadRoms.mockReset();
    downloadRom.mockReset();
    downloadRomsNative.mockReset().mockResolvedValue(undefined);
    snackbarInfo.mockReset();
    snackbarError.mockReset();
  });

  it("offers the download action by default", () => {
    select(rom(1));

    expect(
      mountBar().find('[aria-label="gallery.selection-download"]').exists(),
    ).toBe(true);
  });

  // Hosts whose rows have no file on disk (the Missing games tab) opt out,
  // so the bar never offers a transfer that can only fail.
  it("drops the download action when the host hides it", () => {
    select(rom(1));

    expect(
      mountBar({ hideDownload: true })
        .find('[aria-label="gallery.selection-download"]')
        .exists(),
    ).toBe(false);
  });

  it("keeps the browser bulk ZIP for multi-selection", async () => {
    select(rom(1), rom(2));
    const wrapper = mountBar();

    await wrapper
      .get('[aria-label="gallery.selection-download"]')
      .trigger("click");

    expect(bulkDownloadRoms).toHaveBeenCalledWith({ romIDs: [1, 2] });
    expect(snackbarInfo).toHaveBeenCalledWith(
      'gallery.selection-download-many:{"n":2}',
    );
  });

  it("queues selected ROMs natively in Rommate", async () => {
    isDesktop.value = true;
    const selected = [rom(1), rom(2)];
    select(...selected);
    const wrapper = mountBar();

    await wrapper
      .get('[aria-label="gallery.selection-download"]')
      .trigger("click");
    await flushPromises();

    expect(downloadRomsNative).toHaveBeenCalledWith(selected);
    expect(bulkDownloadRoms).not.toHaveBeenCalled();
    expect(downloadRom).not.toHaveBeenCalled();
    expect(snackbarInfo).toHaveBeenCalledWith(
      'gallery.selection-download-many:{"n":2}',
    );
  });

  it("keeps the browser single-ROM download", async () => {
    const selected = rom(1);
    select(selected);
    const wrapper = mountBar();

    await wrapper
      .get('[aria-label="gallery.selection-download"]')
      .trigger("click");

    expect(downloadRom).toHaveBeenCalledWith({ rom: selected });
    expect(bulkDownloadRoms).not.toHaveBeenCalled();
  });
});

describe("SelectionBar bulk uninstall", () => {
  beforeEach(() => {
    storeGallerySelection().clear();
    isDesktop.value = false;
    for (const key of Object.keys(localDownloadFiles)) {
      delete localDownloadFiles[key];
    }
    for (const key of Object.keys(localDownloadRecords)) {
      delete localDownloadRecords[key];
    }
    confirmLocalDelete.mockReset().mockResolvedValue(true);
    deleteLocalRom.mockReset().mockResolvedValue(undefined);
    snackbarError.mockReset();
    snackbarSuccess.mockReset();
  });

  it("shows only for an all-installed eligible desktop selection", () => {
    const selected = [rom(1), rom(2)];
    isDesktop.value = true;
    selected.forEach((game) => {
      localDownloadFiles[localKey(game)] = true;
    });
    select(...selected);

    expect(
      mountBar().find('[aria-label="rom.local-file-uninstall"]').exists(),
    ).toBe(true);
  });

  it("hides outside desktop mode and for mixed selections", () => {
    const selected = [rom(1), rom(2)];
    localDownloadFiles[localKey(selected[0]!)] = true;
    select(...selected);

    expect(
      mountBar().find('[aria-label="rom.local-file-uninstall"]').exists(),
    ).toBe(false);

    isDesktop.value = true;
    expect(
      mountBar().find('[aria-label="rom.local-file-uninstall"]').exists(),
    ).toBe(false);
  });

  it("hides while any selected game is downloading", () => {
    const selected = [rom(1), rom(2)];
    isDesktop.value = true;
    selected.forEach((game) => {
      localDownloadFiles[localKey(game)] = true;
    });
    localDownloadRecords[localKey(selected[1]!)] = { event: "progress" };
    select(...selected);

    expect(
      mountBar().find('[aria-label="rom.local-file-uninstall"]').exists(),
    ).toBe(false);
  });

  it("confirms once and uninstalls every selected game", async () => {
    const selected = [rom(1), rom(2)];
    isDesktop.value = true;
    selected.forEach((game) => {
      localDownloadFiles[localKey(game)] = true;
    });
    select(...selected);
    const wrapper = mountBar();

    await wrapper
      .get('[aria-label="rom.local-file-uninstall"]')
      .trigger("click");
    await flushPromises();

    expect(confirmLocalDelete).toHaveBeenCalledOnce();
    expect(confirmLocalDelete).toHaveBeenCalledWith({
      title: "rom.local-file-delete-title",
      body: "rom.local-file-delete-body",
      confirmText: "rom.local-file-delete",
      tone: "danger",
    });
    expect(deleteLocalRom.mock.calls.map(([game]) => game.id)).toEqual([1, 2]);
    expect(snackbarSuccess).toHaveBeenCalledTimes(2);
  });

  it("does not uninstall when the confirmation is canceled", async () => {
    const selected = rom(1);
    isDesktop.value = true;
    localDownloadFiles[localKey(selected)] = true;
    confirmLocalDelete.mockResolvedValueOnce(false);
    select(selected);

    await mountBar()
      .get('[aria-label="rom.local-file-uninstall"]')
      .trigger("click");
    await flushPromises();

    expect(deleteLocalRom).not.toHaveBeenCalled();
  });

  it("reports failed local deletions", async () => {
    const selected = [rom(1), rom(2)];
    isDesktop.value = true;
    selected.forEach((game) => {
      localDownloadFiles[localKey(game)] = true;
    });
    deleteLocalRom.mockRejectedValueOnce(new Error("permission denied"));
    select(...selected);

    await mountBar()
      .get('[aria-label="rom.local-file-uninstall"]')
      .trigger("click");
    await flushPromises();

    expect(deleteLocalRom).toHaveBeenCalledTimes(2);
    expect(snackbarError).toHaveBeenCalledWith("rom.local-file-delete-failed");
    expect(snackbarSuccess).toHaveBeenCalledTimes(1);
  });
});

describe("SelectionBar select all", () => {
  it("renders the fixed action bar directly under the document body", async () => {
    select(rom(1));
    const wrapper = mountBar({}, { teleport: false });
    await nextTick();

    const bar = document.body.querySelector(".selection-bar");
    expect(bar?.parentElement).toBe(document.body);

    wrapper.unmount();
  });

  it("triggers the whole-result select-all", async () => {
    select(rom(1));
    const wrapper = mountBar();

    await wrapper
      .get('[aria-label="gallery.selection-select-all"]')
      .trigger("click");

    expect(selectAll).toHaveBeenCalledTimes(1);
  });

  it("labels the button with the filtered-result total when known", () => {
    storeGalleryRoms().total = 42;
    select(rom(1));
    const wrapper = mountBar();

    expect(
      wrapper
        .find("[aria-label='gallery.selection-select-all-count:{\"n\":42}']")
        .exists(),
    ).toBe(true);
  });
});

describe("SelectionBar bulk status", () => {
  it("ignores a status choice while the previous batch is running", async () => {
    let finish: () => void = () => {};
    updateUserRomProps.mockImplementation(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    select(rom(1));
    const wrapper = mountBar(
      {},
      {
        RMenu: { template: "<div><slot /></div>" },
        RMenuItem: {
          props: { disabled: Boolean },
          emits: ["click"],
          template:
            "<button class='status-item' :disabled='disabled' @click=\"$emit('click')\"><slot /></button>",
        },
      },
    );
    const items = wrapper.findAll(".status-item");
    const first = items[0]!;
    const second = items[1]!;

    await first.trigger("click");
    await second.trigger("click");
    expect(updateUserRomProps).toHaveBeenCalledTimes(1);
    expect(second.attributes("disabled")).toBeDefined();

    finish();
    await flushPromises();
    await second.trigger("click");
    expect(updateUserRomProps).toHaveBeenCalledTimes(2);
  });
});

describe("SelectionBar outline", () => {
  beforeEach(() => {
    storeAuth().setCurrentUser(userFixture());
  });

  it("draws the outline from the bar's and notch's measured sizes", async () => {
    const observer = stubResizeObserver();
    const wrapper = mountBar({}, { teleport: false });
    await flushPromises();
    expect(wrapper.find(".selection-bar__outline").exists()).toBe(false);

    // Padding makes each border box bigger than its content box; the outline
    // has to trace the border box.
    const bar = document.body.querySelector(".selection-bar")!;
    const notch = document.body.querySelector(".selection-bar__notch")!;
    observer.resize(bar, 580, 40, { width: 600, height: 48 });
    observer.resize(notch, 48, 32, { width: 64, height: 40 });
    await nextTick();

    const expected = selectionBarOutline({ w: 600, h: 48 }, { w: 64, h: 40 });
    const svg = document.body.querySelector(".selection-bar__outline")!;
    expect(svg.getAttribute("width")).toBe(String(expected?.width));
    expect(svg.querySelector("path")?.getAttribute("d")).toBe(expected?.d);
    wrapper.unmount();
  });
});
