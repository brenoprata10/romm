import type { SuggestionSection } from "@/services/suggestionSections";

const SECTION_ICONS: Record<string, string> = {
  favorite: "mdi-heart",
  verified: "mdi-check-decagram",
  retroachievements: "mdi-trophy-outline",
  collection: "mdi-bookmark-outline",
  company: "mdi-domain",
  playedRelated: "mdi-history",
  favoriteRelated: "mdi-heart-multiple-outline",
};

const GENRE_ICONS: Record<string, string> = {
  action: "mdi-sword-cross",
  adventure: "mdi-map-marker-path",
  arcade: "mdi-gamepad-variant-outline",
  fighting: "mdi-karate",
  music: "mdi-music-note",
  platformer: "mdi-run-fast",
  puzzle: "mdi-puzzle-outline",
  racing: "mdi-racing-helmet",
  "role playing": "mdi-shield-sword-outline",
  rpg: "mdi-shield-sword-outline",
  shooter: "mdi-crosshairs-gps",
  simulation: "mdi-cog-outline",
  sports: "mdi-soccer",
  strategy: "mdi-chess-knight",
};

export type SuggestionSectionIcon =
  | { type: "icon"; icon: string }
  | { type: "platform"; slug: string | undefined };

function normalizedGenreName(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function getSuggestionSectionIcon(
  section: Pick<SuggestionSection, "kind" | "title" | "slug">,
): SuggestionSectionIcon {
  if (section.kind === "platform") {
    return { type: "platform", slug: section.slug };
  }

  if (section.kind === "genre") {
    return {
      type: "icon",
      icon: GENRE_ICONS[normalizedGenreName(section.title)] ?? "mdi-shape-outline",
    };
  }

  return { type: "icon", icon: SECTION_ICONS[section.kind] ?? "mdi-shape-outline" };
}
