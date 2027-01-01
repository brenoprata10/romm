import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRandomSuggestionSection } from "./suggestionSections";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

describe("getRandomSuggestionSection", () => {
  beforeEach(() => invoke.mockReset());

  it("returns the SimpleRom wire payload without frontend key conversion", async () => {
    invoke.mockResolvedValue({
      title: "Favorites",
      kind: "favorite",
      items: [
        {
          id: 8,
          platform_slug: "playstation-2",
          platform_display_name: "PlayStation 2",
          path_cover_large: "/assets/cover.webp",
          is_identified: true,
          rom_user: { is_favorite: true },
          ss_metadata: { box3d_path: "/assets/box.png" },
        },
      ],
    });

    await expect(getRandomSuggestionSection(["favorite", "genre"])).resolves.toEqual({
      title: "Favorites",
      kind: "favorite",
      items: [
        {
          id: 8,
          platform_slug: "playstation-2",
          platform_display_name: "PlayStation 2",
          path_cover_large: "/assets/cover.webp",
          is_identified: true,
          rom_user: { is_favorite: true },
          ss_metadata: { box3d_path: "/assets/box.png" },
        },
      ],
    });
    expect(invoke).toHaveBeenCalledWith("command_get_random_section", {
      excludedKinds: ["favorite", "genre"],
    });
  });

  it("preserves an exhausted feed result", async () => {
    invoke.mockResolvedValue(null);
    await expect(getRandomSuggestionSection()).resolves.toBeNull();
    expect(invoke).toHaveBeenCalledWith("command_get_random_section", {
      excludedKinds: [],
    });
  });
});
