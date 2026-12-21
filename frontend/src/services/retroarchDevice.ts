import type { DeviceCreatePayload } from "@/__generated__";
import { getRommTarget } from "@/services/desktopServer";
import syncApi from "@/services/api/sync";
import { uuidv7 } from "@/utils/uuid";

/* eslint-disable romm/no-unscoped-local-storage */
const HOSTNAME_KEY = "romm:rommate-device-hostname";
const DEVICE_KEY_PREFIX = "romm:rommate-device:";

function getStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The next launch can register again from the stable hostname.
  }
}

function hostId(): string {
  const stored = getStored(HOSTNAME_KEY);
  if (stored) return stored;
  const created = uuidv7();
  setStored(HOSTNAME_KEY, created);
  return created;
}
/* eslint-enable romm/no-unscoped-local-storage */

/** Register this Rommate installation as the account's native sync device. */
export async function retroarchDeviceId(
  userId: number,
  { force = false }: { force?: boolean } = {},
): Promise<string> {
  const target = getRommTarget() ?? window.location.origin;
  const cacheKey = `${DEVICE_KEY_PREFIX}${encodeURIComponent(target)}:${userId}`;
  const cached = getStored(cacheKey);
  if (cached && !force) return cached;
  const payload: DeviceCreatePayload = {
    name: "Rommate Desktop",
    platform: "Desktop",
    client: "rommate",
    hostname: hostId(),
    sync_mode: "api",
    allow_existing: true,
  };
  const { data } = await syncApi.registerDevice(payload);
  setStored(cacheKey, data.device_id);
  return data.device_id;
}
