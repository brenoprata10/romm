import { describe, expect, it } from "vitest";
import { getApiRequestPath } from "./desktopServer";

describe("getApiRequestPath", () => {
  it("removes the API prefix from relative download paths", () => {
    expect(getApiRequestPath("/api/saves/7/content/game.srm")).toBe(
      "/saves/7/content/game.srm",
    );
  });

  it("keeps absolute proxy URLs intact", () => {
    const url = "http://127.0.0.1:5080/api/saves/7/content/game.srm";
    expect(getApiRequestPath(url)).toBe(url);
  });

  it("leaves non-API paths unchanged", () => {
    expect(getApiRequestPath("/assets/game.srm")).toBe("/assets/game.srm");
  });
});
