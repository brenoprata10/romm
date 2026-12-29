import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncSaveAndPlay } from "@/services/saveSync";
import { saveContentHash } from "@/utils/saveSync/hash";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  apiGet: vi.fn(),
  registerDevice: vi.fn(),
  negotiate: vi.fn(),
  completeSession: vi.fn(),
  downloadSave: vi.fn(),
  confirmDownloaded: vi.fn(),
  uploadSaves: vi.fn(),
  refreshRetroAchievements: vi.fn(),
  getRom: vi.fn(),
  pushSnapshot: vi.fn(),
  uploadArchivedSave: vi.fn(),
  retroarchDeviceId: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@/services/api", () => ({
  default: { get: mocks.apiGet },
}));

vi.mock("@/services/api/sync", () => ({
  default: {
    registerDevice: mocks.registerDevice,
    negotiate: mocks.negotiate,
    completeSession: mocks.completeSession,
    downloadSave: mocks.downloadSave,
    confirmDownloaded: mocks.confirmDownloaded,
  },
}));

vi.mock("@/services/api/user", () => ({
  default: { refreshRetroAchievements: mocks.refreshRetroAchievements },
}));

vi.mock("@/services/api/save", () => ({
  AUTOSAVE_SLOT: "autosave",
  default: { uploadSaves: mocks.uploadSaves },
}));

vi.mock("@/services/api/rom", () => ({
  default: { getRom: mocks.getRom },
}));

vi.mock("@/islands/snapshots/api", () => ({
  default: { pushSnapshot: mocks.pushSnapshot },
}));

vi.mock("@/services/pending-asset", () => ({
  isSlotConflict: (result?: PromiseSettledResult<unknown>) =>
    result?.status === "rejected" &&
    (result.reason as { response?: { status?: number } })?.response?.status ===
      409,
  uploadArchivedSave: mocks.uploadArchivedSave,
}));

vi.mock("@/services/retroarchDevice", () => ({
  retroarchDeviceId: mocks.retroarchDeviceId,
}));

const ROM = {
  id: 7,
  fs_name_no_ext: "Banjo-Kazooie",
  platform_slug: "snes",
};

function localSave(
  bytes: number[],
  updatedAt = "2026-12-15T20:00:00Z",
  fileName = "Banjo-Kazooie.srm",
) {
  return {
    fileName,
    bytes,
    updatedAt,
    screenshotBytes: [4, 5],
  };
}

function operation(action: string, extras: Record<string, unknown> = {}) {
  return {
    action,
    rom_id: ROM.id,
    file_name: "Banjo-Kazooie.srm",
    slot: "autosave",
    emulator: "snes9x",
    reason: "test",
    ...extras,
  };
}

function launch() {
  return vi.fn().mockResolvedValue(undefined);
}

describe("RetroArch device save sync", () => {
  let localFiles: (ReturnType<typeof localSave> | null)[];

  const nextLocalFile = () => {
    const next = localFiles.shift() ?? null;
    return next
      ? Promise.resolve(next)
      : Promise.reject({ kind: "notFound", message: "Save not found." });
  };

  beforeEach(() => {
    localFiles = [];
    mocks.apiGet.mockReset().mockResolvedValue({
      data: new ArrayBuffer(0),
    });
    mocks.invoke.mockReset().mockImplementation((command: string) => {
      if (command === "command_read_local_save_file") {
        return nextLocalFile();
      }
      return Promise.resolve(undefined);
    });
    mocks.registerDevice.mockReset();
    mocks.negotiate
      .mockReset()
      .mockResolvedValue({ data: { session_id: 41, operations: [] } });
    mocks.completeSession.mockReset().mockResolvedValue(undefined);
    mocks.downloadSave.mockReset();
    mocks.confirmDownloaded.mockReset().mockResolvedValue(undefined);
    mocks.refreshRetroAchievements.mockReset().mockResolvedValue(undefined);
    mocks.uploadSaves
      .mockReset()
      .mockResolvedValue([{ status: "fulfilled", value: { id: 42 } }]);
    mocks.getRom.mockReset().mockResolvedValue({
      data: {
        user_saves: [
          {
            id: 99,
            file_size_bytes: 2,
            updated_at: "2026-12-15T19:00:00Z",
          },
        ],
        user_channels: [],
        snapshot_save_ids: [],
      },
    });
    mocks.pushSnapshot.mockReset().mockResolvedValue({ data: {} });
    mocks.uploadArchivedSave
      .mockReset()
      .mockResolvedValue({ status: "fulfilled", value: { id: 43 } });
    mocks.retroarchDeviceId.mockReset().mockResolvedValue("device-1");
  });

  it("negotiates local autosave and uploads changed bytes after play", async () => {
    localFiles = [localSave([1]), localSave([2], "2026-12-15T20:10:00Z")];
    const launchGame = launch();

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launchGame,
    });

    expect(mocks.negotiate).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceId: "device-1",
        romIds: [ROM.id],
        emulators: ["snes9x"],
        cores: ["snes9x"],
        saves: [
          expect.objectContaining({
            slot: "autosave",
            emulator: "snes9x",
            file_name: "Banjo-Kazooie.srm",
          }),
        ],
      }),
    );
    expect(mocks.uploadSaves).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceId: "device-1",
        slot: "autosave",
        sessionId: 41,
        overwrite: false,
        savesToUpload: [
          expect.objectContaining({
            saveFile: expect.objectContaining({
              name: "Banjo-Kazooie.srm",
            }),
            screenshotFile: expect.objectContaining({
              name: "Banjo-Kazooie.png",
            }),
          }),
        ],
      }),
    );
    expect(mocks.completeSession).toHaveBeenCalledWith(41, {
      operations_completed: 1,
      operations_failed: 0,
    });
    expect(mocks.refreshRetroAchievements).toHaveBeenCalledWith({
      id: 5,
      incremental: true,
    });
    expect(launchGame).toHaveBeenCalledOnce();
  });

  it("refreshes RetroAchievements after RetroArch exits and ignores refresh failures", async () => {
    localFiles = [localSave([1]), localSave([1])];
    const order: string[] = [];
    const launchGame = vi.fn(() => {
      order.push("closed");
      return Promise.resolve();
    });
    mocks.refreshRetroAchievements.mockImplementationOnce(() => {
      order.push("refresh");
      return Promise.reject(new Error("sync unavailable"));
    });

    await expect(
      syncSaveAndPlay({
        rom: ROM,
        userId: 5,
        emulator: "snes9x",
        launch: launchGame,
      }),
    ).resolves.toBeUndefined();

    expect(order).toEqual(["closed", "refresh"]);
    expect(mocks.refreshRetroAchievements).toHaveBeenCalledWith({
      id: 5,
      incremental: true,
    });
    expect(mocks.completeSession).toHaveBeenCalledOnce();
  });

  it("downloads a cloud save before the first local launch", async () => {
    localFiles = [null, localSave([9]), localSave([9])];
    const order: string[] = [];
    mocks.invoke.mockReset().mockImplementation((command: string) => {
      if (command === "command_read_local_save_file") {
        return nextLocalFile();
      }
      if (command === "command_write_local_save_file") order.push("write");
      return Promise.resolve(undefined);
    });
    mocks.negotiate.mockResolvedValueOnce({
      data: {
        session_id: 46,
        operations: [operation("download", { save_id: 99 })],
      },
    });
    mocks.downloadSave.mockImplementationOnce(() => {
      order.push("download");
      return Promise.resolve({ data: new Uint8Array([9]).buffer });
    });
    const launchGame = vi.fn(() => {
      order.push("launch");
      return Promise.resolve();
    });

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launchGame,
    });

    expect(mocks.negotiate).toHaveBeenCalledWith(
      expect.objectContaining({ saves: [], restoreUnlisted: true }),
    );
    expect(order).toEqual(["download", "write", "launch"]);
    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_write_local_save_file",
      expect.objectContaining({ romId: ROM.id, bytes: [9] }),
    );
    expect(mocks.uploadSaves).not.toHaveBeenCalled();
    expect(mocks.completeSession).toHaveBeenCalledWith(46, {
      operations_completed: 1,
      operations_failed: 0,
    });
  });

  it("restores a GameCube GCI using its original filename", async () => {
    const gciFileName = "01-GZ2E-gczelda2.gci";
    localFiles = [
      null,
      localSave([9], "2026-12-15T20:00:00Z", gciFileName),
      localSave([9], "2026-12-15T20:00:00Z", gciFileName),
    ];
    mocks.negotiate.mockResolvedValueOnce({
      data: {
        session_id: 49,
        operations: [
          operation("download", {
            file_name: gciFileName,
            save_id: 99,
          }),
        ],
      },
    });
    mocks.downloadSave.mockResolvedValueOnce({
      data: new Uint8Array([9]).buffer,
    });

    await syncSaveAndPlay({
      rom: { ...ROM, platform_slug: "ngc" },
      userId: 5,
      emulator: "dolphin",
      launch: launch(),
    });

    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_write_local_save_file",
      expect.objectContaining({
        romId: ROM.id,
        fileName: gciFileName,
        bytes: [9],
      }),
    );
    expect(mocks.completeSession).toHaveBeenCalledWith(49, {
      operations_completed: 1,
      operations_failed: 0,
    });
  });

  it("deletes only the GameCube GCI filename returned by the local save service", async () => {
    const gciFileName = "01-GZ2E-gczelda2.gci";
    localFiles = [localSave([1], "2026-12-15T20:00:00Z", gciFileName), null];
    mocks.negotiate.mockResolvedValueOnce({
      data: {
        session_id: 50,
        operations: [operation("delete", { file_name: gciFileName })],
      },
    });

    await syncSaveAndPlay({
      rom: { ...ROM, platform_slug: "ngc" },
      userId: 5,
      emulator: "dolphin",
      launch: launch(),
    });

    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_delete_local_save_file",
      expect.objectContaining({
        romId: ROM.id,
        fileName: gciFileName,
      }),
    );
  });

  it("restores a newer channel save and archives the older local copy", async () => {
    localFiles = [
      localSave([1], "2026-12-15T20:00:00Z"),
      localSave([9], "2026-12-16T22:00:00Z"),
      localSave([9], "2026-12-16T22:00:00Z"),
    ];
    const order: string[] = [];
    mocks.invoke.mockReset().mockImplementation((command: string) => {
      if (command === "command_read_local_save_file") {
        return nextLocalFile();
      }
      if (command === "command_write_local_save_file") order.push("write");
      return Promise.resolve(undefined);
    });
    mocks.uploadArchivedSave.mockImplementationOnce(() => {
      order.push("archive");
      return Promise.resolve({ status: "fulfilled", value: { id: 101 } });
    });
    mocks.apiGet.mockImplementationOnce(() => {
      order.push("download");
      return Promise.resolve({ data: new Uint8Array([9]).buffer });
    });
    const launchGame = vi.fn(() => {
      order.push("launch");
      return Promise.resolve();
    });

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "mgba",
      channelSave: {
        id: 55,
        fileName: "Banjo-Kazooie [channel].srm",
        downloadPath: "/api/saves/55/content",
        contentHash: saveContentHash(new Uint8Array([9])),
        snapshotCreatedAt: "2026-12-16T21:00:00Z",
      },
      launch: launchGame,
    });

    expect(order).toEqual(["archive", "download", "write", "launch"]);
    expect(mocks.apiGet).toHaveBeenCalledWith("/saves/55/content", {
      params: { device_id: "device-1" },
      responseType: "arraybuffer",
    });
    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_write_local_save_file",
      expect.objectContaining({ romId: ROM.id, bytes: [9] }),
    );
    expect(mocks.confirmDownloaded).toHaveBeenCalledWith({
      saveId: 55,
      deviceId: "device-1",
      contentHash: saveContentHash(new Uint8Array([9])),
    });
    expect(mocks.uploadArchivedSave).toHaveBeenCalledWith(
      expect.objectContaining({ bytes: new Uint8Array([1]) }),
    );
    expect(mocks.negotiate).toHaveBeenCalledWith(
      expect.objectContaining({
        saves: [
          expect.objectContaining({
            content_hash: saveContentHash(new Uint8Array([9])),
          }),
        ],
      }),
    );
  });

  it("keeps a newer local save instead of replacing it from a channel", async () => {
    localFiles = [
      localSave([1], "2026-12-16T22:00:00Z"),
      localSave([1], "2026-12-16T22:00:00Z"),
    ];

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "mgba",
      channelSave: {
        id: 55,
        fileName: "Banjo-Kazooie [channel].srm",
        downloadPath: "/api/saves/55/content",
        contentHash: saveContentHash(new Uint8Array([9])),
        snapshotCreatedAt: "2026-12-16T21:00:00Z",
      },
      launch: launch(),
    });

    expect(mocks.apiGet).not.toHaveBeenCalled();
    expect(mocks.uploadArchivedSave).not.toHaveBeenCalled();
    expect(mocks.confirmDownloaded).not.toHaveBeenCalled();
  });

  it("uploads a local save before launching when RomM lacks it", async () => {
    localFiles = [localSave([1]), localSave([1])];
    const order: string[] = [];
    mocks.negotiate.mockResolvedValueOnce({
      data: {
        session_id: 47,
        operations: [operation("upload")],
      },
    });
    mocks.uploadSaves.mockImplementationOnce(() => {
      order.push("upload");
      return Promise.resolve([{ status: "fulfilled", value: { id: 100 } }]);
    });
    const launchGame = vi.fn(() => {
      order.push("launch");
      return Promise.resolve();
    });

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launchGame,
    });

    expect(order).toEqual(["upload", "launch"]);
    expect(mocks.uploadSaves).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 47, overwrite: true }),
    );
    expect(mocks.completeSession).toHaveBeenCalledWith(47, {
      operations_completed: 1,
      operations_failed: 0,
    });
  });

  it("reports local play time in the completed device-sync session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T20:00:00.000Z"));
    localFiles = [localSave([1]), localSave([1])];
    const launchGame = vi.fn(() => {
      vi.setSystemTime(new Date("2026-12-15T20:00:02.500Z"));
      return Promise.resolve();
    });

    try {
      await syncSaveAndPlay({
        rom: ROM,
        userId: 5,
        recordPlaySession: true,
        emulator: "snes9x",
        launch: launchGame,
      });
    } finally {
      vi.useRealTimers();
    }

    expect(mocks.completeSession).toHaveBeenCalledWith(
      41,
      expect.objectContaining({
        play_sessions: [
          expect.objectContaining({
            rom_id: ROM.id,
            save_slot: "autosave",
            duration_ms: 2500,
          }),
        ],
      }),
    );
  });

  it("reconciles a cloud update that races with a post-play upload", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T20:00:00.000Z"));
    localFiles = [
      localSave([1]),
      localSave([2], "2026-12-15T20:00:02Z"),
      localSave([9], "2026-12-15T20:00:03Z"),
    ];
    mocks.negotiate
      .mockResolvedValueOnce({
        data: { session_id: 41, operations: [] },
      })
      .mockResolvedValueOnce({
        data: {
          session_id: 48,
          operations: [
            operation("conflict", {
              save_id: 99,
              server_updated_at: "2026-12-15T20:00:03Z",
            }),
          ],
        },
      });
    mocks.uploadSaves.mockResolvedValueOnce([
      {
        status: "rejected",
        reason: { response: { status: 409 } },
      },
    ]);
    mocks.downloadSave.mockResolvedValueOnce({
      data: new Uint8Array([9]).buffer,
    });
    mocks.getRom
      .mockResolvedValueOnce({
        data: {
          user_saves: [
            { id: 99, updated_at: "2026-12-15T20:00:03Z", file_size_bytes: 1 },
          ],
        },
      })
      .mockResolvedValueOnce({ data: { user_saves: [] } });
    const launchGame = vi.fn(() => {
      vi.setSystemTime(new Date("2026-12-15T20:00:02.500Z"));
      return Promise.resolve();
    });

    try {
      await syncSaveAndPlay({
        rom: ROM,
        userId: 5,
        recordPlaySession: true,
        emulator: "snes9x",
        launch: launchGame,
      });
    } finally {
      vi.useRealTimers();
    }

    expect(mocks.uploadArchivedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        capturedAt: new Date("2026-12-15T20:00:02Z"),
        bytes: new Uint8Array([2]),
      }),
    );
    expect(mocks.downloadSave).toHaveBeenCalledWith({
      saveId: 99,
      deviceId: "device-1",
      sessionId: 48,
      optimistic: false,
    });
    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_write_local_save_file",
      expect.objectContaining({ romId: ROM.id, bytes: [9] }),
    );
    expect(mocks.completeSession).toHaveBeenCalledWith(
      41,
      expect.objectContaining({
        operations_failed: 1,
        play_sessions: [
          expect.objectContaining({
            rom_id: ROM.id,
            duration_ms: 2500,
          }),
        ],
      }),
    );
    expect(mocks.completeSession).toHaveBeenCalledWith(48, {
      operations_completed: 1,
      operations_failed: 0,
    });
  });

  it("keeps both versions and launches the newer local save", async () => {
    localFiles = [
      localSave([1], "2026-12-15T20:00:00Z"),
      localSave([1], "2026-12-15T20:00:00Z"),
    ];
    mocks.negotiate.mockResolvedValueOnce({
      data: {
        session_id: 42,
        operations: [
          operation("conflict", {
            save_id: 99,
            server_updated_at: "2026-12-15T19:00:00Z",
          }),
        ],
      },
    });
    mocks.uploadSaves.mockResolvedValueOnce([
      {
        status: "fulfilled",
        value: { id: 100, channel_id: "channel-1" },
      },
    ]);
    const channel = (currentSnapshotId: number) => ({
      id: "channel-1",
      label: "default",
      is_own: true,
      rom_file_id: 17,
      current_snapshot_id: currentSnapshotId,
      current: { is_hardcore: false },
    });
    mocks.getRom
      .mockResolvedValueOnce({
        data: {
          user_saves: [
            {
              id: 99,
              channel_id: "channel-1",
              updated_at: "2026-12-15T19:00:00Z",
            },
          ],
          snapshot_save_ids: [],
          user_channels: [channel(10)],
        },
      })
      .mockResolvedValueOnce({
        data: { snapshot_save_ids: [], user_channels: [channel(10)] },
      })
      .mockResolvedValueOnce({
        data: { snapshot_save_ids: [99], user_channels: [channel(11)] },
      });
    const launchGame = launch();

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launchGame,
    });

    expect(mocks.uploadSaves).toHaveBeenCalledWith(
      expect.objectContaining({
        slot: "autosave",
        sessionId: 42,
        overwrite: true,
      }),
    );
    expect(mocks.pushSnapshot).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        manifest: expect.objectContaining({
          expected_current_id: 10,
          parent_snapshot_id: 10,
          save: { copy_of: 99 },
        }),
        deviceId: "device-1",
      }),
    );
    expect(mocks.pushSnapshot).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        manifest: expect.objectContaining({
          expected_current_id: 11,
          parent_snapshot_id: 11,
          save: { copy_of: 100 },
        }),
        deviceId: "device-1",
      }),
    );
    expect(launchGame).toHaveBeenCalledOnce();
  });

  it("archives a cloud conflict that is not attached to a channel", async () => {
    localFiles = [
      localSave([1], "2026-12-15T20:00:00Z"),
      localSave([1], "2026-12-15T20:00:00Z"),
    ];
    mocks.negotiate.mockResolvedValueOnce({
      data: {
        session_id: 45,
        operations: [
          operation("conflict", {
            save_id: 99,
            server_updated_at: "2026-12-15T19:00:00Z",
          }),
        ],
      },
    });
    mocks.getRom.mockResolvedValueOnce({
      data: {
        user_saves: [{ id: 99, updated_at: "2026-12-15T19:00:00Z" }],
      },
    });
    mocks.downloadSave.mockResolvedValueOnce({
      data: new Uint8Array([8]).buffer,
    });
    mocks.uploadSaves.mockResolvedValueOnce([
      { status: "fulfilled", value: { id: 100 } },
    ]);

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launch(),
    });

    expect(mocks.uploadArchivedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        capturedAt: new Date("2026-12-15T19:00:00Z"),
        bytes: new Uint8Array([8]),
      }),
    );
    expect(mocks.uploadSaves).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 45, overwrite: true }),
    );
  });

  it("archives local and launches the newer cloud save", async () => {
    localFiles = [
      localSave([1], "2026-12-15T20:00:00Z"),
      localSave([9], "2026-12-15T21:00:00Z"),
      localSave([9], "2026-12-15T21:00:00Z"),
    ];
    mocks.negotiate.mockResolvedValueOnce({
      data: {
        session_id: 43,
        operations: [
          operation("conflict", {
            save_id: 99,
            server_updated_at: "2026-12-15T21:00:00Z",
          }),
        ],
      },
    });
    const launchGame = launch();
    mocks.getRom
      .mockResolvedValueOnce({
        data: {
          user_saves: [
            { id: 99, updated_at: "2026-12-15T21:00:00Z", file_size_bytes: 1 },
          ],
        },
      })
      .mockResolvedValueOnce({ data: { user_saves: [] } });
    mocks.downloadSave.mockResolvedValueOnce({
      data: new Uint8Array([9]).buffer,
    });

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launchGame,
    });

    expect(mocks.uploadArchivedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        capturedAt: new Date("2026-12-15T20:00:00Z"),
        bytes: new Uint8Array([1]),
      }),
    );
    expect(mocks.downloadSave).toHaveBeenCalledWith({
      saveId: 99,
      deviceId: "device-1",
      sessionId: 43,
      optimistic: false,
    });
    expect(mocks.invoke).toHaveBeenCalledWith(
      "command_write_local_save_file",
      expect.objectContaining({ romId: ROM.id, bytes: [9] }),
    );
    expect(launchGame).toHaveBeenCalledOnce();
  });

  it("promotes the first slotted upload into an empty default channel", async () => {
    localFiles = [localSave([1]), localSave([2], "2026-12-15T20:10:00Z")];
    mocks.uploadSaves.mockResolvedValueOnce([
      {
        status: "fulfilled",
        value: { id: 51, channel_id: "channel-1" },
      },
    ]);
    mocks.getRom.mockResolvedValueOnce({
      data: {
        user_saves: [],
        snapshot_save_ids: [],
        user_channels: [
          {
            id: "channel-1",
            label: "default",
            is_own: true,
            rom_file_id: 17,
            current_snapshot_id: null,
          },
        ],
      },
    });

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launch(),
    });

    expect(mocks.pushSnapshot).toHaveBeenCalledWith({
      manifest: expect.objectContaining({
        rom_file_id: 17,
        channel_id: "channel-1",
        expected_current_id: null,
        save: { copy_of: 51 },
      }),
      deviceId: "device-1",
    });
  });

  it("advances an existing channel with a newly uploaded slot save", async () => {
    localFiles = [localSave([1]), localSave([2], "2026-12-15T20:10:00Z")];
    mocks.uploadSaves.mockResolvedValueOnce([
      {
        status: "fulfilled",
        value: { id: 52, channel_id: "channel-1" },
      },
    ]);
    mocks.getRom.mockResolvedValueOnce({
      data: {
        snapshot_save_ids: [],
        user_channels: [
          {
            id: "channel-1",
            label: "default",
            is_own: true,
            rom_file_id: 17,
            current_snapshot_id: 11,
            current: { is_hardcore: true },
          },
        ],
      },
    });

    await syncSaveAndPlay({
      rom: ROM,
      userId: 5,
      emulator: "snes9x",
      launch: launch(),
    });

    expect(mocks.pushSnapshot).toHaveBeenCalledWith({
      manifest: expect.objectContaining({
        rom_file_id: 17,
        channel_id: "channel-1",
        expected_current_id: 11,
        parent_snapshot_id: 11,
        is_hardcore: true,
        save: { copy_of: 52 },
      }),
      deviceId: "device-1",
    });
  });
});
