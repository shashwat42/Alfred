import assert from "node:assert/strict";
import { act, createElement } from "react";
import { Window } from "happy-dom";
import { createServer } from "vite";

const dom = new Window({ url: "http://localhost/" });
const names = ["window", "document", "navigator", "localStorage", "IS_REACT_ACT_ENVIRONMENT"] as const;
const saved = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : dom[name as keyof Window] });
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};
const gates = { app: deferred(), desktop: deferred(), android: deferred() };
const harness = {
  gates, mode: "quick_input", nativeCalls: [] as string[],
  auth: { loading: true, session: null as null | { account: { id: string } }, requiresAccountChoice: false },
};
Object.assign(globalThis, { __overlayLoadingHarness: harness });
const server = await createServer({
  mode: "development", cacheDir: "node_modules/.vite-overlay-loading-ui",
  optimizeDeps: { noDiscovery: true, entries: [], include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom",
  plugins: [{
    name: "isolated-overlay-loading", enforce: "pre",
    resolveId(id, importer) {
      if (importer?.endsWith("/WindowSurface.tsx")) {
        if (id.endsWith("MainApp.tsx")) return "\0loading-app";
        if (id.endsWith("OverlayRoot.tsx")) return "\0loading-desktop";
        if (id.endsWith("AndroidAssistantApp.tsx")) return "\0loading-android";
      }
      if (id.endsWith("/overlayMode.ts")) return "\0loading-mode";
      if (id.endsWith("/assistantBridge.ts")) return "\0loading-bridge";
      if (id.endsWith("/authContext.ts")) return "\0loading-auth";
    },
    load(id) {
      const prefix = "const h = globalThis.__overlayLoadingHarness;";
      if (id === "\0loading-mode") return prefix + "export const getSavedOverlayMode = () => h.mode;";
      if (id === "\0loading-bridge") return prefix + "export const hasAndroidAssistantBridge = () => true; export const androidAssistantRequest = async type => {h.nativeCalls.push(type);};";
      if (id === "\0loading-auth") return prefix + "export const useAuth = () => h.auth;";
      for (const kind of ["app", "desktop", "android"]) if (id === `\0loading-${kind}`) return prefix + `import {createElement} from 'react'; await h.gates.${kind}.promise; export default function Surface(){return createElement('div', {'data-ready-surface':'${kind}'}, 'Ready');}`;
    },
  }],
});
const { createRoot } = await import("react-dom/client");
const container = document.createElement("div"); document.body.append(container);
const root = createRoot(container);
const settle = () => new Promise(resolve => setTimeout(resolve, 25));
try {
  const { default: WindowSurface } = await server.ssrLoadModule("/src/WindowSurface.tsx");
  const render = async (surface: string) => { await act(async () => { root.render(createElement(WindowSurface, { surface })); await settle(); }); };
  const chrome = () => {
    assert.ok(container.querySelector('.overlay-dimmer[aria-hidden="true"]'));
    assert.equal(container.querySelector('.overlay-launcher-anchor'), null, "Launcher stays in the dock, not in the loading chrome");
    assert.equal(container.querySelector('.overlay-active-border'), null);
  };
  await render("desktop-overlay");
  chrome();
  assert.ok(container.querySelector(".overlay-loading.is-desktop"));
  assert.equal(container.querySelectorAll(".overlay-skeleton-circle").length, 2);
  assert.equal(container.querySelectorAll(".overlay-skeleton-pill").length, 1);
  assert.equal(container.querySelectorAll(".overlay-loading button, .overlay-loading input").length, 0, "Skeletons cannot accept input before Alfred is ready");
  assert.equal(container.querySelector(".alfred-loader"), null);
  await act(async () => { gates.desktop.resolve(); await settle(); });
  chrome();
  assert.ok(container.querySelector('[data-ready-surface="desktop"]'));
  assert.equal(container.querySelector(".overlay-loading"), null);

  await render("android-assistant");
  chrome();
  assert.ok(container.querySelector(".overlay-loading.is-android"));
  assert.equal(container.querySelectorAll(".overlay-skeleton-circle").length, 2);
  assert.equal(harness.nativeCalls.at(-1), "ready", "Native startup skeleton hands over once the React skeleton is mounted");
  await act(async () => { gates.android.resolve(); await settle(); });
  chrome();
  assert.ok(container.querySelector('[data-ready-surface="android"]'));
  assert.equal(container.querySelector(".overlay-loading"), null);

  await render("app");
  assert.equal(container.querySelector(".overlay-dimmer, .overlay-launcher-button, .overlay-loading"), null);
  assert.ok(container.querySelector('.alfred-loader[aria-label="Getting Alfred ready…"]'));
  await act(async () => { gates.app.resolve(); await settle(); });
  assert.ok(container.querySelector('[data-ready-surface="app"]'));

  const { OverlaySessionBoundary } = await server.ssrLoadModule("/src/components/OverlaySessionBoundary.tsx");
  const renderAuth = async () => { await act(async () => { root.render(createElement(OverlaySessionBoundary, null, createElement("input", { "aria-label": "Ask Alfred" }))); }); };
  harness.mode = "voice";
  await renderAuth();
  assert.ok(container.querySelector(".overlay-loading-dock.is-voice .overlay-skeleton-logo"));
  assert.equal(container.querySelector("input"), null);
  harness.auth.loading = false;
  await renderAuth();
  assert.equal(container.querySelector(".overlay-loading"), null, "Missing sessions must show recovery guidance instead of an endless skeleton");
  assert.match(container.textContent!, /Open Alfred/);
  harness.auth.session = { account: { id: "restored-account" } };
  await renderAuth();
  assert.ok(container.querySelector('input[aria-label="Ask Alfred"]'));
  harness.auth.requiresAccountChoice = true;
  await renderAuth();
  assert.equal(container.querySelector("input"), null, "Unconfirmed sessions must not enter the working overlay");
  console.log("PASS: PC/Android skeletons, native startup handoff, dimming and launcher, main-app loader, and session readiness.");
} finally {
  Object.values(gates).forEach(gate => gate.resolve());
  await act(async () => { root.unmount(); await settle(); });
  await server.close(); await dom.happyDOM.abort(); dom.close();
  Reflect.deleteProperty(globalThis, "__overlayLoadingHarness");
  for (const [name, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else Reflect.deleteProperty(globalThis, name); }
}
