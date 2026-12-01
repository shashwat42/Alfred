import assert from "node:assert/strict";
import { act, createElement, StrictMode } from "react";
import { Window } from "happy-dom";
import { createServer } from "vite";

const dom = new Window({ url: "http://localhost/?window=overlay" });
const names = ["window", "document", "navigator", "IS_REACT_ACT_ENVIRONMENT"] as const;
const saved = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : dom[name as keyof Window] });
const harness = { calls: [] as string[], fail: false, hold: false, finish: null as null | (() => void), dismiss: new Set<() => void>(), summon: new Set<() => void>() };
Object.assign(globalThis, { __overlayLogoHarness: harness });
const server = await createServer({
  ssr: { noExternal: ["@tauri-apps/api"] },
  mode: "development", cacheDir: "node_modules/.vite-overlay-logo-ui",
  optimizeDeps: { noDiscovery: true, entries: [], include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom",
  plugins: [{
    name: "isolated-overlay-launcher", enforce: "pre",
    resolveId(id) {
      if (id === "@tauri-apps/api/core") return "\0logo-native";
      if (id === "@tauri-apps/api/event") return "\0logo-events";
      if (id.endsWith("/auth/auth.ts")) return "\0logo-auth";
      if (id.endsWith("/assistantBridge.ts")) return "\0logo-bridge";
    },
    load(id) {
      if (id === "\0logo-auth") return "export const isTauri=()=>true;";
      if (id === "\0logo-events") return "export async function listen(name, handler){const h=globalThis.__overlayLogoHarness;const handlers=name==='alfred:overlay-dismiss'?h.dismiss:h.summon;handlers.add(handler);return ()=>handlers.delete(handler);}";
      const action = `const h=globalThis.__overlayLogoHarness; async function action(name){h.calls.push(name);if(h.fail)throw new Error('App launch failed');if(h.hold)await new Promise(resolve=>{h.finish=resolve;});}`;
      if (id === "\0logo-native") return action + "export const invoke=action;";
      if (id === "\0logo-bridge") return action + "export const hasAndroidAssistantBridge=()=>true;export const androidAssistantRequest=action;";
    },
  }],
});
const { createRoot } = await import("react-dom/client");
const host = document.createElement("div"); document.body.append(host);
const root = createRoot(host);
const settle = () => new Promise(resolve => setTimeout(resolve, 40));
const rectangle = (top: number, bottom: number) => ({ top, bottom, left: 200, right: 800, width: 600, height: bottom - top, x: 200, y: top, toJSON() {} }) as DOMRect;
try {
  const { OverlayChrome } = await server.ssrLoadModule("/src/components/OverlayChrome.tsx");
  for (const platform of ["desktop", "android"] as const) {
    harness.calls.length = 0;
    await act(async () => {
      root.render(createElement(StrictMode, null, createElement(OverlayChrome, { key: platform, platform },
        createElement("div", { "data-overlay-conversation": true, tabIndex: 0 }, createElement("div", { "data-overlay-messages": true }, "Chat")))));
      await settle();
    });
    if (platform === "desktop") {
      const surface = host.querySelector('.overlay-surface-frame')!;
      assert.ok(!surface.classList.contains('is-visible'), 'The whole desktop overlay starts transparent while its native window settles');
      assert.equal(harness.dismiss.size, 1, 'StrictMode retains exactly one close listener');
      await act(async () => { window.dispatchEvent(new dom.Event('alfred:overlay-reveal')); await settle(); });
      assert.ok(surface.classList.contains('is-visible'));
      await act(async () => { harness.dismiss.forEach(handler => handler()); await settle(); });
      assert.ok(surface.classList.contains('is-closing'), 'Native dismissal fades the dimmer and contents through their shared parent');
      assert.ok(host.querySelector('[data-overlay-messages]'), 'Keep the rendered overlay present until its exit fade completes');
      await act(async () => { window.dispatchEvent(new dom.Event('alfred:overlay-reveal')); await settle(); });
      assert.ok(surface.classList.contains('is-closing'), 'Late startup readiness cannot interrupt a close already in progress');
      await act(async () => { harness.summon.forEach(handler => handler()); await settle(); });
      assert.ok(!surface.classList.contains('is-visible'), 'Reopening remains transparent while the compositor settles');
      assert.ok(!surface.classList.contains('is-closing'));
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 320)); });
      assert.ok(surface.classList.contains('is-visible'), 'A shortcut summon replays the fade without discarding the chat');
      assert.equal(harness.summon.size, 1);
    } else {
      assert.equal(harness.dismiss.size, 0, 'Android uses its native session animation without desktop listeners');
      assert.equal(harness.summon.size, 0);
    }
    const pane = host.querySelector<HTMLElement>("[data-overlay-conversation]")!;
    const content = host.querySelector<HTMLElement>("[data-overlay-messages]")!;
    const anchor = host.querySelector<HTMLElement>(".overlay-launcher-anchor")!;
    const button = () => host.querySelector<HTMLButtonElement>('[aria-label="Open Alfred app"]')!;
    let chat = platform === "desktop" ? rectangle(80, 300) : rectangle(400, 570);
    pane.getBoundingClientRect = () => rectangle(0, 600);
    content.getBoundingClientRect = () => chat;
    anchor.getBoundingClientRect = () => platform === "desktop" ? rectangle(520, 576) : rectangle(16, 72);
    Object.defineProperty(pane, "clientHeight", { configurable: true, value: 600 });
    const resize = async () => { await act(async () => { window.dispatchEvent(new dom.Event("resize")); await settle(); }); };
    const wheel = async (deltaY: number) => { await act(async () => { pane.dispatchEvent(new dom.WheelEvent("wheel", { bubbles: true, deltaY })); await settle(); }); };
    await resize();
    assert.ok(!button().disabled, "Short chats leave the logo visible and clickable");
    assert.ok(host.querySelector(".overlay-dimmer"));
    assert.equal(host.querySelector(".overlay-active-border"), null);

    chat = rectangle(0, 590); await resize();
    assert.ok(button().classList.contains("is-away"), "Growing chat moves the logo off-screen");
    assert.equal(button().tabIndex, -1);
    assert.equal(button().getAttribute("aria-hidden"), "true");
    pane.scrollTop = 100;
    await act(async () => { pane.dispatchEvent(new dom.Event("scroll")); await settle(); });
    assert.ok(button().disabled, "Programmatic follow-to-latest scrolling must not reveal the logo");
    await wheel(platform === "desktop" ? -30 : 30);
    assert.ok(!button().disabled, "Reverse scrolling brings the logo back over the long chat");
    await wheel(platform === "desktop" ? 30 : -30);
    assert.ok(button().disabled, "Forward scrolling moves the logo out of the way again");
    const touch = (type: string, clientY: number) => {
      const event = new dom.Event(type, { bubbles: true });
      Object.defineProperty(event, "touches", { value: [{ clientY }] });
      pane.dispatchEvent(event);
    };
    await act(async () => { touch("touchstart", 100); touch("touchmove", platform === "desktop" ? 130 : 70); await settle(); });
    assert.ok(!button().disabled, "Reverse touch scrolling reveals the logo on both platforms");
    await wheel(platform === "desktop" ? 30 : -30);
    await act(async () => { pane.dispatchEvent(new dom.KeyboardEvent("keydown", { bubbles: true, key: platform === "desktop" ? "ArrowUp" : "ArrowDown" })); await settle(); });
    assert.ok(!button().disabled, "Keyboard scrolling can reveal the launcher too");

    harness.hold = true;
    await act(async () => { button().click(); button().click(); await settle(); });
    assert.deepEqual(harness.calls, [platform === "desktop" ? "open_main_from_overlay" : "openApp"], host.textContent ?? "");
    assert.ok(button().disabled, "Repeated clicks cannot open multiple app windows");
    await act(async () => { harness.finish?.(); await settle(); }); harness.hold = false;
    harness.fail = true;
    await act(async () => { button().click(); await settle(); });
    assert.match(host.querySelector('[role="alert"]')!.textContent!, /App launch failed/);
    assert.ok(!button().disabled, "Launch failures allow retry");
    harness.fail = false;
    await act(async () => { button().click(); await settle(); });
    assert.equal(host.querySelector('[role="alert"]'), null);
    // Clearing the conversation must also reset the motion/reveal state.
    chat = rectangle(0, 0); await resize();
    assert.ok(!button().disabled);
  }
  console.log("PASS: shared overlay fade lifecycle, PC/Android collision, scrolling, app launch, duplicate clicks, errors and retry.");
} finally {
  harness.finish?.();
  await act(async () => { root.unmount(); await settle(); });
  await server.close(); await dom.happyDOM.abort(); dom.close();
  Reflect.deleteProperty(globalThis, "__overlayLogoHarness");
  for (const [name, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); }
}
