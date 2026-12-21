import { afterEach, describe, expect, it, vi } from "vitest";
import { isJsResource } from "./scriptLoader";

function response(body: string, contentType: string | null): Response {
  return new Response(body, {
    headers: contentType ? { "content-type": contentType } : {},
  });
}

describe("isJsResource", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects an HTML fallback even when it is labeled as JavaScript", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response("<!doctype html><html>Not found</html>", "application/javascript"),
      ),
    );

    await expect(isJsResource("/assets/emulatorjs/data/loader.js")).resolves.toBe(
      false,
    );
  });

  it("accepts JavaScript with a JavaScript content type", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response("window.EmulatorJS = function () {};", "application/javascript"),
      ),
    );

    await expect(isJsResource("/assets/emulatorjs/data/loader.js")).resolves.toBe(
      true,
    );
  });

  it("sniffs JavaScript when the content type is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response("window.EmulatorJS = function () {};", null),
      ),
    );

    await expect(isJsResource("/assets/emulatorjs/data/loader.js")).resolves.toBe(
      true,
    );
  });
});
