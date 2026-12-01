import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "../auth/auth.ts";
import { androidAssistantRequest, hasAndroidAssistantBridge } from "../android/assistantBridge.ts";
import Logo from "../assets/Alfred_Logo.svg";
import "./overlayChrome.css";

type Platform = "desktop" | "android";

/** The anchor stays still while the button slides, so collision measurements
 * never depend on the position of an already-hidden logo. */
export function OverlayChrome({ platform, children }: { platform: Platform; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const nativeDesktop = platform === "desktop" && isTauri();
  const [visible, setVisible] = useState(!nativeDesktop);
  const [closing, setClosing] = useState(false);
  const [opening, setOpening] = useState(false);
  const openingLock = useRef(false);
  const [error, setError] = useState("");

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

  useEffect(() => {
    const surface = frame.current;
    if (!surface) return;
    let pane: HTMLElement | null = null;
    let content: HTMLElement | null = null;
    let revealed = false;
    let lastScroll = 0;
    let touchY = 0;
    let dragging = false;
    let pendingFrame = 0;
    let disposed = false;
    const observer = typeof window.ResizeObserver === "function" ? new window.ResizeObserver(() => schedule()) : null;

    function measure() {
      pendingFrame = 0;
      const logo = anchor.current?.getBoundingClientRect();
      const chat = content?.getBoundingClientRect();
      if (!logo || !chat || chat.height <= 0 || !pane || pane.clientHeight <= 0) {
        revealed = false;
        setAway(false);
        return;
      }
      const viewport = pane.getBoundingClientRect();
      const approaches = platform === "desktop"
        ? Math.min(chat.bottom, viewport.bottom) >= logo.top - 24
        : Math.max(chat.top, viewport.top) <= logo.bottom + 24;
      setAway(approaches && !revealed);
    }
    function schedule() {
      if (!disposed && !pendingFrame) pendingFrame = window.requestAnimationFrame(measure);
    }
    function refresh() {
      const nextPane = surface!.querySelector<HTMLElement>("[data-overlay-conversation]");
      const nextContent = nextPane?.querySelector<HTMLElement>("[data-overlay-messages]") ?? null;
      if (nextPane !== pane || nextContent !== content) {
        pane = nextPane; content = nextContent; revealed = false;
        dragging = false;
        lastScroll = pane?.scrollTop ?? 0;
        observer?.disconnect();
        observer?.observe(surface!);
        if (pane) observer?.observe(pane);
        if (content) observer?.observe(content);
      }
      schedule();
    }
    function isChatEvent(event: Event) {
      return Boolean(pane && event.target && pane.contains(event.target as Node));
    }
    function direction(delta: number) {
      if (Math.abs(delta) < 2) return;
      revealed = platform === "desktop" ? delta < 0 : delta > 0;
      schedule();
    }
    const scroll = (event: Event) => {
      if (event.target !== pane || !pane) return;
      const delta = pane.scrollTop - lastScroll;
      lastScroll = pane.scrollTop;
      // Programmatic follow-to-latest scrolling must not count as a reverse
      // gesture, particularly on Android where new turns grow upward.
      if (dragging) direction(delta);
      schedule();
    };
    const wheel = (event: WheelEvent) => { if (isChatEvent(event)) direction(event.deltaY); };
    const touchStart = (event: TouchEvent) => { if (isChatEvent(event)) touchY = event.touches[0]?.clientY ?? 0; };
    const touchMove = (event: TouchEvent) => {
      if (!isChatEvent(event) || !event.touches[0]) return;
      const next = event.touches[0].clientY;
      direction(touchY - next); touchY = next;
    };
    const key = (event: KeyboardEvent) => {
      if (!isChatEvent(event)) return;
      const delta = ["ArrowUp", "PageUp", "Home"].includes(event.key) ? -10
        : ["ArrowDown", "PageDown", "End"].includes(event.key) ? 10 : 0;
      if (delta) direction(delta);
    };
    const pointerDown = (event: PointerEvent) => { dragging = event.pointerType !== "touch" && isChatEvent(event); };
    const pointerUp = () => { dragging = false; };
    const mutations = new window.MutationObserver(refresh);
    mutations.observe(surface, { childList: true, subtree: true, characterData: true });
    surface.addEventListener("scroll", scroll, true);
    surface.addEventListener("wheel", wheel, { passive: true });
    surface.addEventListener("touchstart", touchStart, { passive: true });
    surface.addEventListener("touchmove", touchMove, { passive: true });
    surface.addEventListener("keydown", key);
    surface.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", pointerUp);
    window.addEventListener("resize", refresh);
    refresh();
    return () => {
      disposed = true;
      mutations.disconnect(); observer?.disconnect();
      if (pendingFrame) window.cancelAnimationFrame(pendingFrame);
      surface.removeEventListener("scroll", scroll, true);
      surface.removeEventListener("wheel", wheel);
      surface.removeEventListener("touchstart", touchStart);
      surface.removeEventListener("touchmove", touchMove);
      surface.removeEventListener("keydown", key);
      surface.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", pointerUp);
      window.removeEventListener("resize", refresh);
    };
  }, [platform]);

  async function openApp() {
    if (openingLock.current) return;
    openingLock.current = true;
    setOpening(true); setError("");
    try {
      if (platform === "android" && hasAndroidAssistantBridge()) await androidAssistantRequest("openApp");
      else if (isTauri()) await invoke("open_main_from_overlay");
      else window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open Alfred. Please try again.");
    } finally { openingLock.current = false; setOpening(false); }
  }

  return <div ref={frame} className={`overlay-surface-frame is-${platform}${visible ? " is-visible" : ""}${closing ? " is-closing" : ""}`}>
    <div className="overlay-dimmer" aria-hidden="true" />
    {children}
    <div ref={anchor} className="overlay-launcher-anchor">
      <button type="button" className={`overlay-launcher-button${away ? " is-away" : ""}`} data-overlay-content
        aria-label="Open Alfred app" aria-hidden={away || undefined} aria-busy={opening}
        disabled={away || opening} tabIndex={away ? -1 : 0} onClick={() => void openApp()}>
        <img src={Logo} alt="" />
      </button>
    </div>
    {error && <p className="overlay-launcher-error" role="alert" data-overlay-content>{error}</p>}
  </div>;
}
