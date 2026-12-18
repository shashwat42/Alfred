import assert from "node:assert/strict";
import { act, createElement, StrictMode } from "react";
import { Window } from "happy-dom";
import { createServer } from "vite";

const dom = new Window({ url: "http://localhost/?window=overlay" });
const names = ["window", "document", "navigator", "IS_REACT_ACT_ENVIRONMENT"] as const;
const saved = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : dom[name as keyof Window] });
const harness = { platform: "desktop", calls: [] as string[], fail: false, hold: false, finish: null as null | (() => void), dismiss: new Set<() => void>(), summon: new Set<() => void>() };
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
      if (id === "\0logo-bridge") return action + "export const hasAndroidAssistantBridge=()=>h.platform==='android';export const androidAssistantRequest=action;";
    },
  }],
});
const { createRoot } = await import("react-dom/client");
const host = document.createElement("div"); document.body.append(host);
const root = createRoot(host);
const settle = () => new Promise(resolve => setTimeout(resolve, 40));
try {
  const { OverlayChrome } = await server.ssrLoadModule("/src/components/OverlayChrome.tsx");
  const { OverlayDock } = await server.ssrLoadModule("/src/components/OverlayDock.tsx");
  for (const platform of ["desktop", "android"] as const) {
    harness.platform = platform; harness.calls.length = 0;
    await act(async () => {
      root.render(createElement(StrictMode, null, createElement(OverlayChrome, { key: platform, platform },
        createElement(OverlayDock, { voice: true, onSwitchMode() {}, onDismiss() {} }))));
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
      assert.ok(host.querySelector('.overlay-dock'), 'Keep the rendered overlay present until its exit fade completes');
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
    const button = () => host.querySelector<HTMLButtonElement>('[aria-label="Open Alfred app"]')!;
    assert.ok(button().closest('.overlay-dock'), 'App launcher is integrated into the pill on both platforms');
    assert.equal(host.querySelector('.overlay-launcher-anchor'), null, 'No detached launcher remains');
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

  }
  console.log("PASS: shared overlay fade lifecycle, PC/Android integrated launcher, app launch, duplicate clicks, errors and retry.");
} finally {
  harness.finish?.();
  await act(async () => { root.unmount(); await settle(); });
  await server.close(); await dom.happyDOM.abort(); dom.close();
  Reflect.deleteProperty(globalThis, "__overlayLogoHarness");
  for (const [name, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); }
}
