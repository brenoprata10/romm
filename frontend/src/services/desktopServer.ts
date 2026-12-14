import { isTauri } from "@tauri-apps/api/core";

const SERVER_TARGET_KEY = "settings.rommTarget";

export function isRommateDesktop(): boolean {
  return isTauri();
}

export function getRommTarget(): string | null {
  if (!isRommateDesktop()) {
    return null;
  }

  // This is an app-level server selection made before a Romm user is known.
  // eslint-disable-next-line romm/no-unscoped-local-storage
  return localStorage.getItem(SERVER_TARGET_KEY);
}

export function saveRommTarget(target: string): void {
  if (!isRommateDesktop()) {
    return;
  }

  // This is an app-level server selection made before a Romm user is known.
  // eslint-disable-next-line romm/no-unscoped-local-storage
  localStorage.setItem(SERVER_TARGET_KEY, target);
}

export function clearRommTarget(): void {
  if (!isRommateDesktop()) {
    return;
  }

  // This is an app-level server selection made before a Romm user is known.
  // eslint-disable-next-line romm/no-unscoped-local-storage
  localStorage.removeItem(SERVER_TARGET_KEY);
}
