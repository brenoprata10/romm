import { describe, expect, it } from "vitest";
import { parseWidgetOrder, WIDGETS } from "./widgets";

describe("Home widget order", () => {
  it("excludes anniversaries and random pick", () => {
    const ids = WIDGETS.map((widget) => widget.id);

    expect(ids).not.toContain("randomPick");
    expect(ids).not.toContain("anniversaries");
  });

  it("appends active downloads after the existing widgets", () => {
    const order = parseWidgetOrder(
      "randomPick,anniversaries,recentAchievements,playingNow,libraryStats",
    );

    expect(order).not.toContain("randomPick");
    expect(order).not.toContain("anniversaries");
    expect(order.at(-1)).toBe("activeDownloads");
  });
});
