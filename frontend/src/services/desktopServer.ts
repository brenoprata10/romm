import { isTauri } from "@tauri-apps/api/core";

const SERVER_TARGET_KEY = "settings.rommTarget";
const PACKAGED_PROXY_ORIGIN = "http://127.0.0.1:5080";

export function getRommProxyOrigin(): string | undefined {
  return isRommateDesktop() && !import.meta.env.DEV
    ? PACKAGED_PROXY_ORIGIN
    : undefined;
}

export function getRommApiBaseUrl(): string {
  const origin = getRommProxyOrigin();
  return origin ? `${origin}/api` : "/api";
}

/** Strip the `/api` prefix when Axios will add it from `baseURL`. */
export function getApiRequestPath(downloadPath: string): string {
  return downloadPath.replace(/^\/api(?=\/|$)/, "");
}

export function getRommProxyUrl(path: string): string {
  const origin = getRommProxyOrigin();
  if (!origin) return path;

  if (!path.startsWith("http://") && !path.startsWith("https://")) {
    return new URL(path, `${origin}/`).toString();
  }

  const target = getRommTarget();
  if (!target) return path;

  try {
    const requested = new URL(path);
    const server = new URL(target);
    if (
      requested.origin !== server.origin ||
      (!requested.pathname.startsWith("/api/") &&
        !requested.pathname.startsWith("/assets/"))
    ) {
      return path;
    }

    return `${origin}${requested.pathname}${requested.search}${requested.hash}`;
  } catch {
    return path;
  }
}

export function isRommProxyUrl(path: string): boolean {
  if (
    path.startsWith("/api/") ||
    path.startsWith("/assets/romm/resources")
  ) {
    return true;
  }

  if (!path.startsWith("http://") && !path.startsWith("https://")) {
    return false;
  }

  const target = getRommTarget();
  if (!target) return false;

  try {
    const requested = new URL(path);
    const server = new URL(target);
    return (
      requested.origin === server.origin &&
      (requested.pathname.startsWith("/api/") ||
        requested.pathname.startsWith("/assets/"))
    );
  } catch {
    return false;
  }
}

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
