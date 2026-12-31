import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteLocalSave,
  readLocalSave,
  writeLocalSave,
} from "@/services/localSaveService";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

const ROM = {
  id: 25,
  fs_name_no_ext: "Monster Hunter Tri",
  platform_slug: "wii",
};

const nativeSave = {
  fileName: "Monster Hunter Tri.zip",
  bytes: [1, 2, 3],
  updatedAt: "2026-12-30T12:00:00Z",
  screenshotBytes: null,
};

describe("Wii local save adapter", () => {
  beforeEach(() => {
    mocks.invoke.mockReset().mockImplementation((command: string) => {
      if (command === "command_read_local_save_file") {
        return Promise.resolve(nativeSave);
      }
      return Promise.resolve(undefined);
    });
  });

  it("writes the ZIP payload without a platform-specific filename", async () => {
    await writeLocalSave(ROM, "remote-save.zip", new Uint8Array([4, 5]));

    expect(mocks.invoke).toHaveBeenNthCalledWith(
      1,
      "command_write_local_save_file",
      { romId: ROM.id, bytes: [4, 5] },
    );
    expect(mocks.invoke).toHaveBeenNthCalledWith(
      2,
      "command_read_local_save_file",
      { romId: ROM.id },
    );
  });

  it("deletes the Wii save directory using the ROM metadata target", async () => {
    await deleteLocalSave(
      ROM,
      {
        fileName: nativeSave.fileName,
        bytes: new Uint8Array(nativeSave.bytes),
        updatedAt: nativeSave.updatedAt,
        screenshotBytes: null,
      },
    );

    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_delete_local_save_file",
      { romId: ROM.id },
    );
  });

  it("maps native NotFound reads to an empty local save", async () => {
    mocks.invoke.mockRejectedValueOnce({
      kind: "notFound",
      message: "Wii save directory not found.",
    });

    await expect(readLocalSave(ROM)).resolves.toBeNull();
  });
});
