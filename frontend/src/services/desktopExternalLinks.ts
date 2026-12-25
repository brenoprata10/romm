import { invoke } from "@tauri-apps/api/core";
import { isRommateDesktop } from "@/services/desktopServer";

export function handleDesktopExternalLinkClick(
  event: MouseEvent,
  href: string,
): void {
  if (!isRommateDesktop() || event.defaultPrevented || event.button !== 0) {
    return;
  }

  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return;
  }

  if (
    !["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ||
    url.origin === window.location.origin
  ) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  void invoke("command_open_external_url", { url: url.href }).catch((error) => {
    console.error("Could not open external link:", error);
  });
}
