import { useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "../auth/auth.ts";
import "./overlayChrome.css";

type Platform = "desktop" | "android";

/** Own the shared dimmer and native show/dismiss transition. */
export function OverlayChrome({ platform, children }: { platform: Platform; children: ReactNode }) {
  const nativeDesktop = platform === "desktop" && isTauri();
  const [visible, setVisible] = useState(!nativeDesktop);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!nativeDesktop) return;
    let disposed = false;
    let dismissing = false;
    const unlisteners: (() => void)[] = [];
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    const reveal = () => { if (!dismissing) setVisible(true); };
    const summon = () => {
      clearTimeout(revealTimer);
      dismissing = false;
      setVisible(false); setClosing(false);
      revealTimer = setTimeout(() => { if (!disposed) reveal(); }, 300);
    };
    window.addEventListener("alfred:overlay-reveal", reveal);
    for (const [name, handler] of [
      ["alfred:overlay-dismiss", () => { clearTimeout(revealTimer); dismissing = true; setClosing(true); }],
      ["alfred:overlay-summon", summon],
    ] as const) {
      void listen(name, () => { if (!disposed) handler(); }).then(stop => {
        if (disposed) stop(); else unlisteners.push(stop);
      }).catch(() => {});
    }
    return () => {
      disposed = true;
      clearTimeout(revealTimer);
      unlisteners.forEach(stop => stop());
      window.removeEventListener("alfred:overlay-reveal", reveal);
    };
  }, [nativeDesktop]);

  return <div className={`overlay-surface-frame is-${platform}${visible ? " is-visible" : ""}${closing ? " is-closing" : ""}`}>
    <div className="overlay-dimmer" aria-hidden="true" />
    {children}
  </div>;
}
