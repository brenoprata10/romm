import { describe, expect, it } from "vitest";
import { getSuggestionSectionIcon } from "./suggestionSectionIcon";

describe("getSuggestionSectionIcon", () => {
  it.each([
    ["favorite", "mdi-heart"],
    ["verified", "mdi-check-decagram"],
    ["retroachievements", "mdi-trophy-outline"],
    ["collection", "mdi-bookmark-outline"],
    ["company", "mdi-domain"],
    ["playedRelated", "mdi-history"],
    ["favoriteRelated", "mdi-heart-multiple-outline"],
  ])("maps %s sections to their own icon", (kind, icon) => {
    expect(getSuggestionSectionIcon({ kind, title: "Anything" })).toEqual({
      type: "icon",
      icon,
    });
  });

  it.each([
    ["Action", "mdi-sword-cross"],
    ["Adventure", "mdi-map-marker-path"],
    ["Arcade", "mdi-gamepad-variant-outline"],
    ["Fighting", "mdi-karate"],
    ["Music", "mdi-music-note"],
    ["Platformer", "mdi-run-fast"],
    ["Puzzle", "mdi-puzzle-outline"],
    ["Racing", "mdi-racing-helmet"],
    ["Role-Playing", "mdi-shield-sword-outline"],
    ["RPG", "mdi-shield-sword-outline"],
    ["Shooter", "mdi-crosshairs-gps"],
    ["Simulation", "mdi-cog-outline"],
    ["Sports", "mdi-soccer"],
    ["Strategy", "mdi-chess-knight"],
  ])("maps the %s genre to a distinct icon", (title, icon) => {
    expect(getSuggestionSectionIcon({ kind: "genre", title })).toEqual({
      type: "icon",
      icon,
    });
  });

  it("normalizes genre case, spacing, and accents", () => {
    expect(
      getSuggestionSectionIcon({ kind: "genre", title: "  ROLE   PLAYÍNG " }),
    ).toEqual({ type: "icon", icon: "mdi-shield-sword-outline" });
  });

  it("uses the generic genre icon for unknown genres and kinds", () => {
    expect(getSuggestionSectionIcon({ kind: "genre", title: "New Genre" })).toEqual({
      type: "icon",
      icon: "mdi-shape-outline",
    });
    expect(getSuggestionSectionIcon({ kind: "other", title: "Other" })).toEqual({
      type: "icon",
      icon: "mdi-shape-outline",
    });
  });

  it("uses platform sections' slugs for their icons", () => {
    expect(
      getSuggestionSectionIcon({
        kind: "platform",
        title: "Nintendo 64",
        slug: "nintendo-64",
      }),
    ).toEqual({ type: "platform", slug: "nintendo-64" });
  });
});
