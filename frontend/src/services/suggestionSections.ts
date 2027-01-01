import { invoke } from "@tauri-apps/api/core";
import type { SimpleRom } from "@/stores/roms";

export interface SuggestionSection {
  items: SimpleRom[];
  title: string;
  kind: string;
  slug?: string;
  isUnidentified?: boolean;
}

export async function getRandomSuggestionSection(
  excludedKinds: readonly string[] = [],
): Promise<SuggestionSection | null> {
  return invoke<SuggestionSection | null>("command_get_random_section", {
    excludedKinds,
  });
}
