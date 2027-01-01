import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import type { RAGameRomAchievement } from "@/__generated__";
import storeAuth from "@/stores/auth";
import { romFixture } from "@/utils/rom.fixtures";
import RetroAchievementsSuggestionRow from "./RetroAchievementsSuggestionRow.vue";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

vi.mock("@/components/GameCard", () => ({
  GameCard: defineComponent({
    props: { rom: { type: Object, required: true } },
    template: '<div data-test="game-card">{{ rom.name }}</div>',
  }),
}));

function achievement(
  overrides: Partial<RAGameRomAchievement> = {},
): RAGameRomAchievement {
  return {
    ra_id: 10,
    title: "First achievement",
    description: "Finish the first level",
    points: 5,
    num_awarded: 100,
    num_awarded_hardcore: 50,
    badge_id: "badge-10",
    badge_url_lock: "/badges/10-lock.png",
    badge_path_lock: null,
    badge_url: "/badges/10.png",
    badge_path: null,
    display_order: 1,
    type: "progression",
    ...overrides,
  };
}

describe("RetroAchievementsSuggestionRow", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows the user's unlocked count and previews achievement badges", () => {
    storeAuth().setCurrentUser({
      ra_progression: {
        total: 1,
        results: [
          {
            rom_ra_id: 555,
            max_possible: 2,
            num_awarded: 1,
            num_awarded_hardcore: 1,
            earned_achievements: [
              {
                id: "badge-10",
                ra_id: 10,
                title: "First achievement",
                badge_url: "/badges/10.png",
                date: "2027-01-01",
              },
            ],
          },
        ],
      },
    } as never);
    const rom = romFixture({
      id: 8,
      name: "Example game",
      ra_id: 555,
      merged_ra_metadata: {
        achievements: [
          achievement(),
          achievement({
            ra_id: 11,
            title: "Second achievement",
            badge_id: "badge-11",
            display_order: 2,
          }),
        ],
      },
    });

    const wrapper = mount(RetroAchievementsSuggestionRow, {
      props: { rom },
    });

    expect(wrapper.get('[role="progressbar"]').attributes("aria-valuenow"))
      .toBe("1");
    expect(wrapper.get('[role="progressbar"]').attributes("aria-valuemax"))
      .toBe("2");
    expect(wrapper.text()).toContain("1/2 rom.achievements-earned");
    expect(wrapper.findAll(".r-discover-ra-game__achievement")).toHaveLength(2);
    expect(wrapper.findAll(".r-discover-ra-game__badge")[0]?.attributes("src"))
      .toBe("/badges/10.png");
    expect(wrapper.findAll(".r-discover-ra-game__badge")[1]?.attributes("src"))
      .toBe("/badges/10-lock.png");
  });

  it("keeps metadata preview to four achievements", () => {
    const rom = romFixture({
      ra_id: 555,
      merged_ra_metadata: {
        achievements: [
          achievement({ ra_id: 1, display_order: 1 }),
          achievement({ ra_id: 2, display_order: 2 }),
          achievement({ ra_id: 3, display_order: 3 }),
          achievement({ ra_id: 4, display_order: 4 }),
          achievement({ ra_id: 5, display_order: 5 }),
        ],
      },
    });

    const wrapper = mount(RetroAchievementsSuggestionRow, {
      props: { rom },
    });

    expect(wrapper.findAll(".r-discover-ra-game__achievement")).toHaveLength(4);
  });

  it("shows a localized empty state when achievement metadata is missing", () => {
    const wrapper = mount(RetroAchievementsSuggestionRow, {
      props: { rom: romFixture({ ra_id: 555, merged_ra_metadata: null }) },
    });

    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("rom.achievements-no-data");
  });
});
