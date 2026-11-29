import { isTauri } from "../auth/auth.ts";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { desktopPlatform } from "./desktopPlatform.ts";

/**
 * Covers the current monitor so the active border reaches the screen edges.
 * Wayland uses a composited maximized window covering the available work area.
 * The dock itself stays centered near the top inside this transparent surface.
 */
export async function positionOverlayAtTop(): Promise<void> {
  if (isTauri()) {
    try {
      const win = getCurrentWebviewWindow();
      const linux = desktopPlatform(navigator.userAgent) === "linux";
      if (linux && await win.isMaximized()) return;
      const { PhysicalPosition, PhysicalSize } = await import("@tauri-apps/api/dpi");
      const { currentMonitor } = await import("@tauri-apps/api/window");
      const monitor = await currentMonitor();
      if (monitor) {
        await win.setSize(new PhysicalSize(monitor.size.width, monitor.size.height));
        await win.setPosition(new PhysicalPosition(monitor.position.x, monitor.position.y));
      }
    } catch (e) {
      console.warn("Failed to position overlay at top:", e);
    }
  }
}

