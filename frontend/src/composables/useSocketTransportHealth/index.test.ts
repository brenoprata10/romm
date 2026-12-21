import { describe, expect, it } from "vitest";
import {
  shouldShowSocketTransportWarning,
  transportLooksDegraded,
} from "./index";

describe("transportLooksDegraded", () => {
  it("treats polling as degraded", () => {
    expect(transportLooksDegraded("polling")).toBe(true);
  });

  it("treats polling as healthy when it is the desktop transport", () => {
    expect(transportLooksDegraded("polling", true)).toBe(false);
  });

  it("treats websocket as healthy", () => {
    expect(transportLooksDegraded("websocket")).toBe(false);
  });

  it("treats missing transport as healthy", () => {
    expect(transportLooksDegraded(undefined)).toBe(false);
  });
});

describe("shouldShowSocketTransportWarning", () => {
  it("suppresses the websocket warning for the desktop polling transport", () => {
    expect(shouldShowSocketTransportWarning(true, true)).toBe(false);
  });

  it("shows degraded websocket status in a browser", () => {
    expect(shouldShowSocketTransportWarning(false, true)).toBe(true);
  });
});
