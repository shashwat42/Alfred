import { useLayoutEffect, useState, type CSSProperties } from "react";

interface Placement {
  target: Element | null;
  center: number;
  width: number;
  bottom: number;
  height: number;
}

/** Keep the portal in the top dialog layer, centered over the usable app area. */
export function useNotificationPlacement() {
  const [placement, setPlacement] = useState<Placement>({ target: null, center: 0, width: 0, bottom: 20, height: 440 });
  useLayoutEffect(() => {
    const observed = new Set<Element>();
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    function update() {
      const dialogs = document.querySelectorAll("dialog[open]");
      const target = dialogs.item(dialogs.length - 1) ?? document.body;
      const main = document.querySelector(".App:not(.is-android) .Main");
      const sidebar = main?.querySelector(".desktop-app-nav");
      const navigation = document.querySelector(".App.is-android > .mobile-navigation-shell");
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth);
      const viewportBottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
      const area = main?.getBoundingClientRect();
      const sidebarArea = sidebar?.getBoundingClientRect();
      const left = Math.max(viewportLeft, area?.left ?? viewportLeft, sidebarArea?.right ?? viewportLeft);
      const right = Math.min(viewportRight, area?.right ?? viewportRight);
      const navigationArea = navigation?.getBoundingClientRect();
      let bottomEdge = navigationArea?.height ? Math.min(viewportBottom, navigationArea.top) : viewportBottom;
      const toastWidth = Math.max(0, Math.min(380, right - left - 32));
      const center = (left + right) / 2;
      const obstacles = Array.from(document.querySelectorAll(".App .Main.mobile-tab-assistant .chat-prompt-input-wrapper, .App .overview-action-dock"));
      for (const obstacle of obstacles) {
        const bounds = obstacle.getBoundingClientRect();
        const visible = window.getComputedStyle(obstacle).visibility !== "hidden";
        if (visible && bounds.height > 0 && bounds.top < bottomEdge && bounds.bottom > viewportBottom - 180 && bounds.left < center + toastWidth / 2 && bounds.right > center - toastWidth / 2) bottomEdge = Math.min(bottomEdge, bounds.top);
      }
      const bottom = Math.max(16, window.innerHeight - bottomEdge + 16);
      const next = {
        target, center, width: toastWidth, bottom,
        height: Math.max(100, Math.min(440, bottomEdge - Math.max(16, area?.top ?? 0) - 32)),
      };
      setPlacement(previous => Object.keys(next).every(key => previous[key as keyof Placement] === next[key as keyof Placement]) ? previous : next);
      const elements = new Set([main, sidebar, navigation, target, ...obstacles].filter((element): element is Element => Boolean(element)));
      for (const element of observed) if (!elements.has(element)) { resize?.unobserve(element); observed.delete(element); }
      for (const element of elements) if (!observed.has(element)) { resize?.observe(element); observed.add(element); }
    }
    update();
    const mutations = new MutationObserver(update);
    mutations.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "open", "hidden"] });
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    return () => {
      mutations.disconnect(); resize?.disconnect();
      window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true);
      window.visualViewport?.removeEventListener("resize", update); window.visualViewport?.removeEventListener("scroll", update);
    };
  }, []);
  return {
    target: placement.target,
    style: {
      left: placement.center, width: placement.width, bottom: placement.bottom,
      "--notification-max-height": `${placement.height}px`,
    } as CSSProperties,
  };
}
