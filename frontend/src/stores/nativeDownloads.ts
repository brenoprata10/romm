import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
  getRommTarget,
  isRommateDesktop,
} from "@/services/desktopServer";
import { setDesktopDownloadProgress } from "@/services/desktopDownloadProgress";
import { notifyRomDownloadCompleted } from "@/services/desktopNotifications";
import romApi from "@/services/api/rom";
import {
  getInstalledRomQuery,
  resolveInstalledRomFiles,
  type InstalledRomEntry,
} from "@/services/installedRomScan";
import {
  cancelNativeDownloadedRomScan,
  cancelNativeRomDownload,
  deleteNativeRom,
  isNativeRomDownloaded,
  listNativeDownloadedRoms,
  startNativeRomDownload,
  type NativeDownloadEvent,
} from "@/services/tauriDownloads";
import storePlatforms from "@/stores/platforms";
import type { SimpleRom } from "@/stores/roms";
import { getNativeDownloadFileName } from "@/utils/downloadPath";

export interface NativeRomDownload {
  id: string;
  event: "waiting" | "started" | "progress" | "finished";
  rom: SimpleRom;
  downloaded: number;
  progress: number;
  speed: number;
}

const LOCAL_FILE_CACHE_MS = 30_000;
export const INSTALLED_ROMS_LIMIT = 15;
const INSTALLED_ROM_SCAN_INTERVAL_MS = 10 * 60 * 1000;
const MAX_CONCURRENT_DOWNLOADS = 3;
const PERSISTED_DOWNLOADS_STORAGE_KEY = "rommate.native-downloads.v1";
const FNV1A_32_OFFSET_BASIS = 0x811c9dc5;
const FNV1A_32_PRIME = 0x01000193;
const HEXADECIMAL_RADIX = 16;

interface PersistedDownload {
  id: string;
  romId: number;
  order: number;
}

interface PersistedDownloads {
  version: 1;
  jobs: PersistedDownload[];
}

interface QueuedDownload {
  id: string;
  start: () => void;
  cancel: () => void;
}

export const useNativeDownloadsStore = defineStore("nativeDownloads", () => {
  const localFiles = ref<Record<string, boolean>>({});
  const localFileCheckedAt = ref<Record<string, number>>({});
  const downloads = ref<Record<string, NativeRomDownload>>({});
  const checks = new Map<string, Promise<boolean>>();
  const activeDownloads = new Map<string, Promise<void>>();
  const activeDownloadIds = new Set<string>();
  const downloadQueue: QueuedDownload[] = [];
  const pendingCancellations = new Set<string>();
  const downloadOrder = new Map<string, number>();
  const installedRomFiles = ref<InstalledRomEntry[]>([]);
  const scanningInstalledRoms = ref(false);
  const downloadingRomIds = computed(
    () =>
      new Set(
        Object.values(downloads.value)
          .filter((download) => download.event !== "finished")
          .map((download) => download.rom.id),
      ),
  );
  const installedRomIds = computed(
    () =>
      new Set(
        installedRomFiles.value
          .map(({ rom }) => rom.id)
          .filter((id) => !downloadingRomIds.value.has(id)),
      ),
  );
  const installedRoms = computed(() => {
    return installedRomFiles.value
      .filter(({ rom }) => !downloadingRomIds.value.has(rom.id))
      .sort(
        (left, right) =>
          (right.installedAtMs ?? 0) - (left.installedAtMs ?? 0),
      )
      .slice(0, INSTALLED_ROMS_LIMIT);
  });
  let scanGeneration = 0;
  let activeScanId: string | null = null;
  let activeCatalogController: AbortController | null = null;
  let scanTimer: ReturnType<typeof setInterval> | null = null;
  let lastInventorySignature: string | null = null;
  let nextDownloadId = 0;
  let restorePromise: Promise<void> | null = null;

  function hashServerAddress(serverAddress: string): string {
    let hashValue = FNV1A_32_OFFSET_BASIS;
    for (
      let characterIndex = 0;
      characterIndex < serverAddress.length;
      characterIndex += 1
    ) {
      hashValue = Math.imul(
        hashValue ^ serverAddress.charCodeAt(characterIndex),
        FNV1A_32_PRIME,
      );
    }
    return (hashValue >>> 0).toString(HEXADECIMAL_RADIX);
  }

  function getPersistedDownloadsStorageKey(): string {
    const serverAddress = getRommTarget() ?? "";
    const serverAddressHash = hashServerAddress(serverAddress);
    return `${PERSISTED_DOWNLOADS_STORAGE_KEY}.${serverAddressHash}`;
  }

  function readPersistedDownloads(): PersistedDownload[] {
    // eslint-disable-next-line romm/no-unscoped-local-storage
    if (!isRommateDesktop() || typeof localStorage === "undefined") return [];

    try {
      // eslint-disable-next-line romm/no-unscoped-local-storage
      const raw = localStorage.getItem(getPersistedDownloadsStorageKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<PersistedDownloads>;
      if (parsed.version !== 1 || !Array.isArray(parsed.jobs)) return [];

      return parsed.jobs
        .filter(
          (job): job is PersistedDownload =>
            typeof job === "object" &&
            job !== null &&
            typeof job.id === "string" &&
            Number.isInteger(job.romId) &&
            Number.isInteger(job.order),
        )
        .sort((left, right) => left.order - right.order);
    } catch {
      return [];
    }
  }

  /* eslint-disable romm/no-unscoped-local-storage */
  function persistPendingDownloads(): void {
    if (!isRommateDesktop() || typeof localStorage === "undefined") return;

    const storageKey = getPersistedDownloadsStorageKey();
    const jobs = Object.values(downloads.value)
      .filter(
        (download) =>
          download.event !== "finished" &&
          !pendingCancellations.has(download.id),
      )
      .map((download) => ({
        id: download.id,
        romId: download.rom.id,
        order: downloadOrder.get(download.id) ?? Number.MAX_SAFE_INTEGER,
      }))
      .sort((left, right) => left.order - right.order);

    try {
      if (jobs.length === 0) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ version: 1, jobs } satisfies PersistedDownloads),
        );
      }
    } catch (error) {
      console.error("[download] Could not persist pending downloads.", error);
    }
  }
  /* eslint-enable romm/no-unscoped-local-storage */

  async function restorePendingDownloads(): Promise<void> {
    if (!isRommateDesktop()) return;
    if (restorePromise) return restorePromise;

    const jobs = readPersistedDownloads();
    if (jobs.length === 0) return;

    restorePromise = (async () => {
      // Rust downloads can outlive a webview reload, so stop them before requeueing the same ROMs.
      const cancellations = await Promise.allSettled(
        jobs.map(({ id }) => cancelNativeRomDownload(id)),
      );
      const cancellationFailure = cancellations.find(
        (result) => result.status === "rejected",
      );
      if (cancellationFailure?.status === "rejected") {
        throw cancellationFailure.reason;
      }

      const responses = await Promise.all(
        jobs.map(({ romId }) => romApi.getRomSimple({ romId })),
      );
      const roms = responses.map(({ data }) => data);
      const alreadyDownloaded = await Promise.all(
        roms.map((rom) => checkLocalFile(rom, true)),
      );

      roms.forEach((rom, index) => {
        if (!alreadyDownloaded[index]) {
          void startDownload(rom).catch((error: unknown) => {
            console.error("[download] Could not restart a pending ROM.", error);
          });
        }
      });
      persistPendingDownloads();
    })().catch((error: unknown) => {
      restorePromise = null;
      throw error;
    });

    return restorePromise;
  }

  function updateNativeDownloadProgress(): void {
    const oldestDownload = Object.values(downloads.value)
      .filter(
        (download) =>
          download.event !== "finished" && activeDownloadIds.has(download.id),
      )
      .sort(
        (left, right) =>
          (downloadOrder.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
          (downloadOrder.get(right.id) ?? Number.MAX_SAFE_INTEGER),
      )[0];

    if (!oldestDownload) {
      void setDesktopDownloadProgress(null);
      return;
    }

    void setDesktopDownloadProgress(
      oldestDownload.progress,
      oldestDownload.event !== "progress" || oldestDownload.progress === 0,
    );
  }

  function fileKey(rom: SimpleRom): string {
    return `${rom.platform_fs_slug}/${getNativeDownloadFileName(rom)}`;
  }

  async function refreshInstalledRoms(): Promise<void> {
    if (!isRommateDesktop()) return;

    const generation = ++scanGeneration;
    activeCatalogController?.abort();

    const scanId = `installed-${Date.now()}-${generation}`;
    const controller = new AbortController();
    activeScanId = scanId;
    activeCatalogController = controller;
    scanningInstalledRoms.value = true;

    try {
      const files = await listNativeDownloadedRoms(scanId);
      if (!files || generation !== scanGeneration) return;

      if (files.length === 0) {
        installedRomFiles.value = [];
        lastInventorySignature = "[]";
        return;
      }

      const platformsStore = storePlatforms();
      if (platformsStore.allPlatforms.length === 0) {
        await platformsStore.fetchPlatforms();
      }
      if (generation !== scanGeneration) return;

      const { platformIds, signature } = getInstalledRomQuery(
        files,
        platformsStore.allPlatforms,
      );
      if (signature === lastInventorySignature) return;

      if (platformIds.length === 0) {
        installedRomFiles.value = [];
        lastInventorySignature = null;
        return;
      }

      const entries = await resolveInstalledRomFiles(
        files,
        platformIds,
        controller.signal,
      );
      if (generation !== scanGeneration) return;

      installedRomFiles.value = entries;
      lastInventorySignature = signature;
    } catch (error) {
      if (generation === scanGeneration && !controller.signal.aborted) {
        console.error("[download] Could not refresh installed ROMs.", error);
      }
    } finally {
      if (activeScanId === scanId) {
        activeScanId = null;
        activeCatalogController = null;
        if (generation === scanGeneration) {
          scanningInstalledRoms.value = false;
        }
      }
    }
  }

  function startInstalledRomPolling(): void {
    if (!isRommateDesktop() || scanTimer) return;
    void restorePendingDownloads().catch(() => {
      console.error("[download] Could not restore pending ROM downloads.");
    });
    void refreshInstalledRoms();
    scanTimer = setInterval(
      () => void refreshInstalledRoms(),
      INSTALLED_ROM_SCAN_INTERVAL_MS,
    );
  }

  function stopInstalledRomPolling(): void {
    if (scanTimer) clearInterval(scanTimer);
    scanTimer = null;
    scanGeneration += 1;
    activeCatalogController?.abort();
    if (activeScanId) {
      void cancelNativeDownloadedRomScan(activeScanId).catch(() => {});
    }
    activeScanId = null;
    scanningInstalledRoms.value = false;
    installedRomFiles.value = [];
    lastInventorySignature = null;
  }

  async function checkLocalFile(
    rom: SimpleRom,
    force = false,
  ): Promise<boolean> {
    if (!isRommateDesktop()) return false;

    const key = fileKey(rom);
    const checkedAt = localFileCheckedAt.value[key] ?? 0;
    if (
      !force &&
      Object.hasOwn(localFiles.value, key) &&
      Date.now() - checkedAt < LOCAL_FILE_CACHE_MS
    ) {
      return localFiles.value[key] ?? false;
    }

    const pending = checks.get(key);
    if (pending) return pending;

    const check = isNativeRomDownloaded(
      getNativeDownloadFileName(rom),
      rom.platform_fs_slug,
      rom.has_multiple_files || (rom.files?.length ?? 0) > 1,
    )
      .then((downloaded) => {
        localFiles.value[key] = downloaded;
        localFileCheckedAt.value[key] = Date.now();
        return downloaded;
      })
      .catch(() => {
        console.error("[download] Could not check the local ROM file.");
        localFiles.value[key] = false;
        localFileCheckedAt.value[key] = Date.now();
        return false;
      })
      .finally(() => checks.delete(key));

    checks.set(key, check);
    return check;
  }

  function finishDownload(
    key: string,
    event: Extract<NativeDownloadEvent, { event: "finished" | "cancelled" }>,
  ) {
    pendingCancellations.delete(event.id);
    if (event.event === "finished") {
      const download = downloads.value[key];
      if (download) {
        downloads.value[key] = {
          ...download,
          event: "finished",
          downloaded:
            download.rom.fs_size_bytes > 0
              ? download.rom.fs_size_bytes
              : download.downloaded,
          progress: 100,
          speed: 0,
        };
        void notifyRomDownloadCompleted(
          download.rom.name ?? download.rom.fs_name_no_ext,
        );
      }
      downloadOrder.delete(event.id);
      persistPendingDownloads();
      localFiles.value[key] = true;
      localFileCheckedAt.value[key] = Date.now();
      void refreshInstalledRoms();
      updateNativeDownloadProgress();
      releaseDownloadSlot(event.id);
      return;
    }

    delete downloads.value[key];
    downloadOrder.delete(event.id);
    persistPendingDownloads();
    localFiles.value[key] = false;
    localFileCheckedAt.value[key] = Date.now();
    void refreshInstalledRoms();
    updateNativeDownloadProgress();
    releaseDownloadSlot(event.id);
  }

  async function downloadRom(rom: SimpleRom): Promise<void> {
    if (!isRommateDesktop()) {
      throw new Error("Native ROM downloads are only available in Rommate.");
    }

    await restorePendingDownloads();
    const active = activeDownloads.get(fileKey(rom));
    if (active) return active;
    return startDownload(rom);
  }

  async function downloadRoms(roms: SimpleRom[]): Promise<void> {
    const results = await Promise.allSettled(roms.map(downloadRom));
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length > 0) {
      throw new Error(`${failed.length} ROM download(s) failed.`);
    }
  }

  async function deleteLocalRom(rom: SimpleRom): Promise<void> {
    if (!isRommateDesktop()) {
      throw new Error("Local ROM deletion is only available in Rommate.");
    }

    const key = fileKey(rom);
    if (downloads.value[key] && downloads.value[key].event !== "finished") {
      throw new Error("Cannot delete a ROM while it is downloading.");
    }

    await deleteNativeRom(
      getNativeDownloadFileName(rom),
      rom.platform_fs_slug,
      rom.has_multiple_files || (rom.files?.length ?? 0) > 1,
    );
    localFiles.value[key] = false;
    localFileCheckedAt.value[key] = Date.now();
    void refreshInstalledRoms();
  }

  function cancelDownload(id: string): Promise<void> {
    const download = Object.values(downloads.value).find(
      (activeDownload) => activeDownload.id === id,
    );
    if (!download || download.event === "finished") return Promise.resolve();
    if (download.event === "waiting") {
      const queueIndex = downloadQueue.findIndex((queued) => queued.id === id);
      if (queueIndex !== -1) {
        downloadQueue.splice(queueIndex, 1)[0]?.cancel();
        return Promise.resolve();
      }
    }
    if (pendingCancellations.has(id)) return Promise.resolve();
    pendingCancellations.add(id);
    persistPendingDownloads();
    return cancelNativeRomDownload(id).catch((error: unknown) => {
      pendingCancellations.delete(id);
      persistPendingDownloads();
      throw error;
    });
  }

  function dismissDownload(id: string): void {
    const entry = Object.entries(downloads.value).find(
      ([, download]) => download.id === id && download.event === "finished",
    );
    if (entry) delete downloads.value[entry[0]];
  }

  function startDownload(rom: SimpleRom): Promise<void> {
    const key = fileKey(rom);
    const active = activeDownloads.get(key);
    if (active) return active;

    const downloadId = `rom-${rom.id}-${Date.now()}-${++nextDownloadId}`;
    downloadOrder.set(downloadId, nextDownloadId);

    let resolveTask!: () => void;
    let rejectTask!: (error: Error) => void;
    const task = new Promise<void>((resolve, reject) => {
      resolveTask = resolve;
      rejectTask = reject;
    });
    const trackedTask = task.finally(() => {
      if (activeDownloads.get(key) === trackedTask) {
        activeDownloads.delete(key);
      }
    });
    activeDownloads.set(key, trackedTask);
    localFiles.value[key] = false;
    downloads.value[key] = {
      id: downloadId,
      event: "waiting",
      rom,
      downloaded: 0,
      progress: 0,
      speed: 0,
    };
    persistPendingDownloads();
    updateNativeDownloadProgress();

    let settled = false;
    const resolveOnce = () => {
      if (settled) return;
      settled = true;
      resolveTask();
    };
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      rejectTask(error);
    };
    const onEvent = (event: NativeDownloadEvent) => {
      if (event.id !== downloadId) return;

      if (event.event === "waiting" || event.event === "started") {
        downloads.value[key] = {
          id: downloadId,
          event: event.event,
          rom,
          downloaded: 0,
          progress: 0,
          speed: 0,
        };
        updateNativeDownloadProgress();
        return;
      }

      if (event.event === "progress") {
        downloads.value[key] = {
          id: downloadId,
          event: "progress",
          rom,
          downloaded: event.downloaded,
          progress: event.progress,
          speed: event.speed,
        };
        updateNativeDownloadProgress();
        return;
      }

      if (event.event === "finished" || event.event === "cancelled") {
        finishDownload(key, event);
        resolveOnce();
        return;
      }

      delete downloads.value[key];
      downloadOrder.delete(downloadId);
      persistPendingDownloads();
      pendingCancellations.delete(downloadId);
      localFiles.value[key] = false;
      localFileCheckedAt.value[key] = Date.now();
      void refreshInstalledRoms();
      updateNativeDownloadProgress();
      releaseDownloadSlot(downloadId);
      rejectOnce(new Error("The native download failed."));
    };

    const start = () => {
      activeDownloadIds.add(downloadId);
      void startNativeRomDownload(downloadId, rom.id, onEvent).catch(
        (error: unknown) => {
          if (settled) return;
          delete downloads.value[key];
          downloadOrder.delete(downloadId);
          persistPendingDownloads();
          pendingCancellations.delete(downloadId);
          localFiles.value[key] = false;
          localFileCheckedAt.value[key] = Date.now();
          void refreshInstalledRoms();
          updateNativeDownloadProgress();
          releaseDownloadSlot(downloadId);
          rejectOnce(
            error instanceof Error ? error : new Error(String(error)),
          );
        },
      );
    };
    const cancel = () => {
      finishDownload(key, { event: "cancelled", id: downloadId });
      resolveOnce();
    };
    downloadQueue.push({ id: downloadId, start, cancel });
    pumpDownloadQueue();

    return trackedTask;
  }

  function pumpDownloadQueue(): void {
    while (
      activeDownloadIds.size < MAX_CONCURRENT_DOWNLOADS &&
      downloadQueue.length > 0
    ) {
      const queued = downloadQueue.shift();
      if (queued) queued.start();
    }
  }

  function releaseDownloadSlot(id: string): void {
    activeDownloadIds.delete(id);
    pumpDownloadQueue();
  }

  return {
    localFiles,
    downloads,
    installedRomIds,
    installedRoms,
    scanningInstalledRoms,
    checkLocalFile,
    refreshInstalledRoms,
    startInstalledRomPolling,
    stopInstalledRomPolling,
    restorePendingDownloads,
    downloadRom,
    downloadRoms,
    deleteLocalRom,
    cancelDownload,
    dismissDownload,
  };
});
