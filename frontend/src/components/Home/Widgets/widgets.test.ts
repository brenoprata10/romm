import { describe, expect, it } from "vitest";
import { parseWidgetOrder } from "./widgets";

describe("Home widget order", () => {
  it("appends active downloads after the existing widgets", () => {
    const order = parseWidgetOrder(
      "randomPick,anniversaries,recentAchievements,playingNow,libraryStats",
    );

    expect(order.at(-1)).toBe("activeDownloads");
  });
});
