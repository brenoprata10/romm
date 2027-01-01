import { describe, expect, it } from "vitest";
import {
  NAV_FILLED_ICONS,
  navDestinationAt,
  navTargetsFor,
} from "./index";

describe("navDestinationAt", () => {
  it.each([
    ["/", "home"],
    ["/platforms", "platforms"],
    ["/platforms/", "platforms"],
    ["/platform/12", "platforms"],
    ["/collections", "collections"],
    ["/collection/smart/3", "collections"],
    ["/search", "search"],
    ["/discover", "discover"],
  ])("puts %s under %s", (path, id) => {
    expect(navDestinationAt(path)).toBe(id);
  });

  it.each(["/platform-invalid", "/collectionsx", "/searching", "/rom/7"])(
    "leaves %s outside every destination",
    (path) => {
      expect(navDestinationAt(path)).toBeNull();
    },
  );
});

describe("navTargetsFor", () => {
  it("puts Discover after Search in Rommate desktop", () => {
    expect(navTargetsFor(true).map(({ id }) => id)).toEqual([
      "home",
      "platforms",
      "collections",
      "discover",
      "search",
    ]);
  });

  it("does not expose Discover in the browser", () => {
    expect(navTargetsFor(false).map(({ id }) => id)).toEqual([
      "home",
      "platforms",
      "collections",
      "search",
    ]);
  });

  it("uses the filled lightbulb icon in the bottom navigation", () => {
    expect(NAV_FILLED_ICONS.discover).toBe("mdi-lightbulb-on");
  });
});
