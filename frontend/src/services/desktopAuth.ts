import { invoke } from "@tauri-apps/api/core";
import clientTokenApi from "@/services/api/client-token";
import { isRommateDesktop } from "@/services/desktopServer";

const REMEMBER_AFTER_LOGIN_KEY = "rommate.remember-after-login";

export function rememberAfterLogin(enabled: boolean): void {
  if (!isRommateDesktop()) return;
  if (enabled) {
    sessionStorage.setItem(REMEMBER_AFTER_LOGIN_KEY, "true");
  } else {
    sessionStorage.removeItem(REMEMBER_AFTER_LOGIN_KEY);
  }
}

export async function finishRememberedLogin(
  scopes: string[],
): Promise<boolean> {
  if (
    !isRommateDesktop() ||
    sessionStorage.getItem(REMEMBER_AFTER_LOGIN_KEY) !== "true"
  ) {
    return false;
  }

  sessionStorage.removeItem(REMEMBER_AFTER_LOGIN_KEY);
  await saveRememberedLogin(scopes);
  return true;
}

export async function saveRememberedLogin(scopes: string[]): Promise<void> {
  if (!isRommateDesktop()) return;

  const { data } = await clientTokenApi.createToken({
    name: "Rommate desktop",
    scopes,
    expires_in: "1y",
  });

  try {
    await invoke("command_store_persistent_login", {
      tokenId: data.id,
      token: data.raw_token,
    });
  } catch (error) {
    await clientTokenApi.deleteToken(data.id).catch(() => undefined);
    throw error;
  }
}

export async function clearRememberedLogin(): Promise<{
  hadToken: boolean;
  hadSession: boolean;
}> {
  if (!isRommateDesktop()) {
    return { hadToken: false, hadSession: true };
  }
  return invoke<{ hadToken: boolean; hadSession: boolean }>(
    "command_clear_persistent_login",
  );
}
