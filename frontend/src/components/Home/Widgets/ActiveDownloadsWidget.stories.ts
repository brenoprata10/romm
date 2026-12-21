import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { useRouter } from "vue-router";
import type { SimpleRom } from "@/stores/roms";
import { ROUTES } from "@/plugins/router";
import {
  useNativeDownloadsStore,
  type NativeRomDownload,
} from "@/stores/nativeDownloads";
import { romFixture } from "@/utils/rom.fixtures";
import ActiveDownloadsWidget from "./ActiveDownloadsWidget.vue";

function coverArt(title: string, background: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="128" viewBox="0 0 96 128"><defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="${background}"/><stop offset="1" stop-color="#10131d"/></linearGradient></defs><rect width="96" height="128" fill="url(#bg)"/><circle cx="72" cy="32" r="25" fill="${accent}" opacity=".72"/><path d="M0 94 43 42l53 61v25H0z" fill="${accent}" opacity=".42"/><path d="M0 108 31 73l28 26 18-18 19 23v24H0z" fill="#111827" opacity=".8"/><text x="8" y="112" fill="white" font-family="Arial,sans-serif" font-size="8" font-weight="700">${title}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function rom(
  id: number,
  name: string,
  platformSlug: string,
  platformName: string,
  size: number,
  cover: string,
): SimpleRom {
  return romFixture({
    id,
    name,
    fs_name: `${name.toLowerCase().replaceAll(" ", "-")}.rom`,
    platform_slug: platformSlug,
    platform_fs_slug: platformSlug,
    platform_display_name: platformName,
    fs_size_bytes: size,
    path_cover_small: cover,
    path_cover_large: cover,
    is_identified: true,
  });
}

const downloads: NativeRomDownload[] = [
  {
    id: "storybook-pokemon",
    event: "progress",
    rom: rom(
      7,
      "Pokémon Black Version",
      "nds",
      "Nintendo DS",
      1024 ** 3,
      coverArt("POKÉMON BLACK", "#202b48", "#d34f55"),
    ),
    downloaded: 500 * 1024 ** 2,
    progress: 50,
    speed: 1,
  },
  {
    id: "storybook-zelda",
    event: "progress",
    rom: rom(
      8,
      "The Legend of Zelda: The Minish Cap",
      "gba",
      "Game Boy Advance",
      612 * 1024 ** 2,
      coverArt("THE MINISH CAP", "#285345", "#e0b856"),
    ),
    downloaded: 284 * 1024 ** 2,
    progress: 46,
    speed: 3.2,
  },
  {
    id: "storybook-metroid",
    event: "progress",
    rom: rom(
      9,
      "Metroid Fusion",
      "gba",
      "Game Boy Advance",
      128 * 1024 ** 2,
      coverArt("METROID FUSION", "#223c50", "#6fc2c0"),
    ),
    downloaded: 71 * 1024 ** 2,
    progress: 55,
    speed: 0.82,
  },
];

const meta = {
  title: "Home/Active Downloads",
  component: ActiveDownloadsWidget,
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof ActiveDownloadsWidget>;

export default meta;
type Story = StoryObj<typeof meta>;

function renderDownloads(items: NativeRomDownload[]) {
  return () => ({
    components: { ActiveDownloadsWidget },
    setup() {
      const router = useRouter();
      if (!router.hasRoute(ROUTES.ROM)) {
        router.addRoute({
          name: ROUTES.ROM,
          path: "/rom/:rom",
          component: { render: () => null },
        });
      }
      const store = useNativeDownloadsStore();
      store.downloads = Object.fromEntries(
        items.map((download) => [
          `${download.rom.platform_fs_slug}/${download.rom.fs_name}`,
          download,
        ]),
      );
      return {};
    },
    template: "<ActiveDownloadsWidget />",
  });
}

export const MultipleDownloads: Story = {
  name: "Multiple downloads",
  render: renderDownloads(downloads),
};

export const SingleDownload: Story = {
  name: "Single download",
  render: renderDownloads(downloads.slice(0, 1)),
};

export const StartingDownload: Story = {
  name: "Starting download",
  render: renderDownloads([
    {
      ...downloads[0]!,
      event: "started",
      downloaded: 0,
      progress: 0,
      speed: 0,
    },
  ]),
};

export const CompletedDownload: Story = {
  name: "Completed download",
  render: renderDownloads([
    {
      ...downloads[0]!,
      event: "finished",
      downloaded: downloads[0]!.rom.fs_size_bytes,
      progress: 100,
      speed: 0,
    },
  ]),
};
