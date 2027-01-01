import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDiscoverStore } from "./discover";
import storeAuth from "./auth";

const { getRandomSuggestionSection, target } = vi.hoisted(() => ({
  getRandomSuggestionSection: vi.fn(),
  target: { value: "https://server.example" },
}));

vi.mock("@/services/desktopServer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/desktopServer")>()),
  isRommateDesktop: () => true,
  getRommTarget: () => target.value,
}));

vi.mock("@/services/suggestionSections", () => ({
  getRandomSuggestionSection,
}));

function initialize(userId = 7) {
  setActivePinia(createPinia());
  storeAuth().setCurrentUser({ id: userId } as never);
  return useDiscoverStore();
}

describe("Discover store", () => {
  beforeEach(() => {
    localStorage.clear();
    target.value = "https://server.example";
    vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
    getRandomSuggestionSection.mockReset();
  });

  it("persists sections across store recreation without another request", async () => {
    getRandomSuggestionSection.mockResolvedValue({
      title: "Favorites",
      kind: "favorite",
      items: [],
    });
    const first = initialize();
    await first.prepareForVisit();
    await first.loadNextSection();

    const restored = initialize();
    await restored.prepareForVisit();

    expect(restored.sections.map(({ kind }) => kind)).toEqual(["favorite"]);
    expect(getRandomSuggestionSection).toHaveBeenCalledOnce();
  });

  it("clears stale sections on visit after ten minutes", async () => {
    getRandomSuggestionSection.mockResolvedValue({
      title: "By genre",
      kind: "genre",
      items: [],
    });
    const first = initialize();
    await first.prepareForVisit();
    await first.loadNextSection();
    vi.setSystemTime(Date.now() + 10 * 60 * 1000);

    const refreshed = initialize();
    await refreshed.prepareForVisit();

    expect(refreshed.sections).toEqual([]);
    expect(refreshed.ended).toBe(false);
    expect(getRandomSuggestionSection).toHaveBeenCalledOnce();
  });

  it("keeps caches isolated by server and user", async () => {
    getRandomSuggestionSection.mockResolvedValue({
      title: "Favorites",
      kind: "favorite",
      items: [],
    });
    const first = initialize(7);
    await first.prepareForVisit();
    await first.loadNextSection();

    target.value = "https://other.example";
    const otherServer = initialize(7);
    await otherServer.prepareForVisit();
    expect(otherServer.sections).toEqual([]);

    target.value = "https://server.example";
    const otherUser = initialize(8);
    await otherUser.prepareForVisit();
    expect(otherUser.sections).toEqual([]);
  });

  it("excludes single-use kinds and the previous kind from the next request", async () => {
    getRandomSuggestionSection
      .mockResolvedValueOnce({ title: "Favorites", kind: "favorite", items: [] })
      .mockResolvedValueOnce({ title: "By genre", kind: "genre", items: [] });
    const store = initialize();
    await store.prepareForVisit();
    await store.loadNextSection();
    await store.loadNextSection();

    expect(getRandomSuggestionSection.mock.calls).toEqual([
      [[]],
      [["favorite"]],
    ]);
  });

  it("deduplicates concurrent fetches", async () => {
    let resolveRequest!: (value: { title: string; kind: string; items: [] }) => void;
    getRandomSuggestionSection.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    const store = initialize();
    await store.prepareForVisit();
    const first = store.loadNextSection();
    const second = store.loadNextSection();
    resolveRequest({ title: "By genre", kind: "genre", items: [] });
    await Promise.all([first, second]);

    expect(getRandomSuggestionSection).toHaveBeenCalledOnce();
  });
});
