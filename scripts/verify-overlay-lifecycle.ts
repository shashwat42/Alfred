import assert from 'node:assert/strict';
import { act, createElement, StrictMode } from 'react';
import { Window } from 'happy-dom';
import { createServer } from 'vite';

const dom = new Window({ url: 'http://localhost:5173/?window=overlay' });
const names = ['window', 'document', 'navigator', 'localStorage', 'CustomEvent', 'requestAnimationFrame', 'cancelAnimationFrame', 'IS_REACT_ACT_ENVIRONMENT'] as const;
const saved = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
for (const name of names) Object.defineProperty(globalThis, name, {
  configurable: true, writable: true,
  value: name === 'IS_REACT_ACT_ENVIRONMENT' ? true
    : name === 'requestAnimationFrame' || name === 'cancelAnimationFrame' ? dom[name].bind(dom)
      : dom[name as keyof Window],
});
Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'usb-test', label: 'USB microphone' }] } });
const handlers = new Map<string, Set<() => void>>();
const harness = {
  handlers, closes: 0, signals: [] as AbortSignal[], replies: [] as ((value: unknown) => void)[],
  maximized: false, monitor: null as unknown, positions: [] as unknown[], sizes: [] as unknown[],
};
Object.assign(globalThis, { __overlayHarness: harness });
Object.assign(dom, { __TAURI_INTERNALS__: {} });
const server = await createServer({
  mode: 'development', cacheDir: 'node_modules/.vite-overlay-lifecycle',
  optimizeDeps: { noDiscovery: true, entries: [], include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
  ssr: { noExternal: ['@tauri-apps/api'] },
  plugins: [{
    name: 'isolated-overlay-native-adapter', enforce: 'pre',
    resolveId(id) {
      if (id.endsWith('/aiChat.ts')) return '\0overlay-chat';
      if (id === '@tauri-apps/api/event') return '\0overlay-events';
      if (id === '@tauri-apps/api/webviewWindow') return '\0overlay-window';
      if (id === '@tauri-apps/api/window') return '\0overlay-monitor';
      if (id === '../auth/AuthContext.tsx') return '\0overlay-auth-provider';
      if (id === '../auth/authContext.ts') return '\0overlay-auth-context';
    },
    load(id) {
      if (id === '\0overlay-chat') return `export const boundVoiceResources=x=>x; export const buildSafeChatContext=x=>x; export const sendChatMessage=(context,signal)=>new Promise(resolve=>{globalThis.__overlayHarness.signals.push(signal);globalThis.__overlayHarness.replies.push(resolve);});`;
      if (id === '\0overlay-events') return `export async function listen(name, handler) {
        await Promise.resolve();
        const handlers = globalThis.__overlayHarness.handlers;
        if (!handlers.has(name)) handlers.set(name, new Set());
        handlers.get(name).add(handler);
        return () => handlers.get(name).delete(handler);
      }`;
      if (id === '\0overlay-window') return `export function getCurrentWebviewWindow() {
        return { show: async () => {}, setFocus: async () => {}, close: async () => { globalThis.__overlayHarness.closes++; },
          isMaximized: async () => globalThis.__overlayHarness.maximized,
          setSize: async ({ width, height }) => globalThis.__overlayHarness.sizes.push({ width, height }),
          setPosition: async ({ x, y }) => globalThis.__overlayHarness.positions.push({ x, y }) };
      }`;
      if (id === '\0overlay-monitor') return 'export async function currentMonitor() { return globalThis.__overlayHarness.monitor; }';
      if (id === '\0overlay-auth-provider') return 'export const AuthProvider = ({ children }) => children;';
      if (id === '\0overlay-auth-context') return 'export const useAuth = () => ({ session: { account: { id: "fixture" } } });';
    },
  }],
});
const { createRoot } = await import('react-dom/client');
const container = document.createElement('div'); document.body.append(container);
const root = createRoot(container);
let starts = 0, cancels = 0;
let rejectRecording: ((error: Error) => void) | undefined;
let resolveRecording: ((value: unknown) => void) | undefined;
const nativeSetTimeout = globalThis.setTimeout;
const nativeClearTimeout = globalThis.clearTimeout;
const idleTimers = new Map<ReturnType<typeof setTimeout>, () => void>();
globalThis.setTimeout = ((callback: () => void, delay?: number, ...args: unknown[]) => {
  if (delay === 60000) { const timer = {} as ReturnType<typeof setTimeout>; idleTimers.set(timer, callback); return timer; }
  return nativeSetTimeout(callback, delay, ...args);
}) as typeof setTimeout;
globalThis.clearTimeout = ((timer: ReturnType<typeof setTimeout>) => { if (!idleTimers.delete(timer)) nativeClearTimeout(timer); }) as typeof clearTimeout;
const expireIdle = async () => { assert.equal(idleTimers.size, 1, 'Exactly one one-minute idle timer'); const [timer, callback] = [...idleTimers][0]; idleTimers.delete(timer); await act(async () => { callback(); await settle(); }); };
const click = async (label: string) => { const button = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`) ?? Array.from(container.querySelectorAll("button")).find(button => button.textContent === label); assert.ok(button, label); await act(async () => { button.click(); await settle(); }); };
const settle = () => new Promise(resolve => setTimeout(resolve, 25));
try {
  const { audioRecorder } = await server.ssrLoadModule('/src/lib/audioRecorder.ts');
  let recordingActive = false;
  let manualSends = 0;
  audioRecorder.isRecording = () => recordingActive;
  audioRecorder.stop = async () => {
    assert.ok(recordingActive); recordingActive = false; manualSends++;
    const result = { audio: new Blob(["stub"], { type: "audio/wav" }), durationMs: 1000 };
    resolveRecording?.(result); return result;
  };
  audioRecorder.recordTurn = (config: { onRecordingStarted?: () => void }) => {
    recordingActive = true; config?.onRecordingStarted?.();
    starts++;
    return new Promise((resolve, reject) => { resolveRecording = resolve; rejectRecording = reject; });
  };
  audioRecorder.cancel = () => {
    recordingActive = false; cancels++;
    rejectRecording?.(new Error('Test recording cancelled'));
    rejectRecording = undefined;
  };
  localStorage.setItem('alfred_session', JSON.stringify({token:'fixture',account:{id:'111111111111111111111111',type:'guest'}}));
  localStorage.setItem('alfred_preferences_111111111111111111111111', JSON.stringify({values:{overlayMode:'voice'},pending:{}}));
  const { default: OverlayApp, VoiceOverlay } = await server.ssrLoadModule('/src/overlay/OverlayApp.tsx');
  await act(async () => { root.render(createElement(StrictMode, null, createElement(OverlayApp))); await settle(); });
  for (let attempt = 0; attempt < 100 && !container.querySelector('[aria-label="Mute microphone"]'); attempt++) await act(settle);
  assert.ok(container.querySelector('[aria-label="Mute microphone"]'), 'Voice opens after initial placement');
  assert.equal(handlers.get('alfred:overlay-summon')?.size, 1, 'StrictMode must not leak native subscriptions');
  assert.equal(handlers.get('alfred:overlay-hidden')?.size, 1);
  const beforeHide = cancels;
  await act(async () => { handlers.get('alfred:overlay-hidden')!.forEach(handler => handler()); await settle(); });
  assert.ok(cancels > beforeHide, 'hiding must release the active microphone');
  assert.equal(container.querySelector('[aria-label="Mute microphone"]'), null);
  const beforeSummon = starts;
  await act(async () => { handlers.get('alfred:overlay-summon')!.forEach(handler => handler()); await settle(); });
  assert.ok(starts > beforeSummon, 'summoning must restart voice mode');
  assert.ok(container.querySelector('[aria-label="Mute microphone"]'));
  const dock = container.querySelector('.overlay-dock')!;
  assert.equal(dock.querySelector('img, [aria-label="Open Alfred app"]'), null, 'No logo reserves space in the voice pill');
  assert.equal(dock.lastElementChild?.getAttribute('aria-label'), 'Close overlay');
  assert.ok(dock.querySelector('[aria-label="Clear chat"] svg'), 'Clear chat is an icon inside the pill');
  assert.equal(container.querySelector('[aria-label="Dismiss overlay (Esc)"]'), null);
  const requestsBeforeSend = harness.signals.length;
  await click('Send voice message');
  assert.equal(manualSends, 1, 'Voice Send finalizes the active recording');
  assert.equal(harness.signals.length, requestsBeforeSend + 1, 'Voice Send creates exactly one request');
  assert.equal(container.querySelector<HTMLButtonElement>('[aria-label="Send voice message"]')!.disabled, true, 'Send is disabled while preparing or thinking');
  assert.ok(container.querySelector('.overlay-dock-status .voice-state-spinner'), 'Thinking replaces recording wave');
  await click('Clear chat');
  await act(async () => { harness.replies.shift()?.({ message: { content: 'stale reply' } }); await settle(); });
  assert.ok(!container.textContent?.includes('stale reply'), 'Cleared voice requests cannot restore old history');
  await click('Mute microphone');
  await expireIdle();
  assert.ok(container.querySelector('[aria-label="Unmute microphone"]'), 'Clearing chat preserves mute');
  const beforeResume = starts;
  await click('Unmute microphone');
  for (let attempt = 0; attempt < 30 && starts === beforeResume; attempt++) await act(settle);
  assert.ok(starts > beforeResume, 'Unmuting resumes microphone capture in the same voice session');
  await act(async () => { resolveRecording?.({ audio: new Blob(['stub'], { type: 'audio/wav' }), durationMs: 1000 }); await settle(); });
  await click('Mute microphone');
  assert.equal(harness.signals.at(-1)?.aborted, false, 'Mute does not abort the pending assistant reply');
  await click('Choose input device: System default');
  await click('USB microphone');
  assert.equal(localStorage.getItem('alfred_microphone_input_web'), 'usb-test');
  assert.equal(harness.signals.at(-1)?.aborted, false, 'Changing input does not abort the pending reply');
  const beforeMutedReply = starts;
  await act(async () => { harness.replies.shift()?.({ message: { content: 'retained reply' } }); await settle(); });
  assert.equal(starts, beforeMutedReply, 'Muting during a reply does not restart capture');
  assert.ok(container.querySelector('[aria-label="Unmute microphone"]'), 'Reply completion preserves microphone mute');
  assert.ok(container.textContent?.includes('retained reply'));
  await click('Switch to text mode');
  assert.ok(container.textContent?.includes('retained reply'), 'Mode switch retains chat');
  assert.equal(harness.closes, 0, 'Mode switch does not dismiss');
  const textDock = container.querySelector('.overlay-dock')!;
  assert.equal(textDock.querySelector('img, [aria-label="Open Alfred app"]'), null, 'No logo reserves space in the typing pill');
  assert.equal(textDock.lastElementChild?.getAttribute('aria-label'), 'Close overlay');
  await expireIdle();
  assert.ok(!container.textContent?.includes('retained reply'), 'One minute of inactivity clears the conversation');
  assert.equal(document.activeElement, container.querySelector('input[aria-label="Ask Alfred"]'), 'Typing mode focuses the prompt automatically');
  await act(async () => { window.dispatchEvent(new dom.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle(); });
  // Quick input handles Escape on its focused input.
  await act(async () => { container.querySelector('input')!.dispatchEvent(new dom.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle(); });
  assert.equal(harness.closes, 1, 'Escape still dismisses the overlay');
  await act(settle);
  assert.equal(handlers.get('alfred:overlay-summon')?.size, 2, 'one root and one quick-input subscription');
  await act(async () => { root.unmount(); await settle(); });
  assert.equal(handlers.get('alfred:overlay-summon')?.size, 0);
  assert.equal(handlers.get('alfred:overlay-hidden')?.size, 0);
  const { default: OverlayRoot } = await server.ssrLoadModule('/src/overlay/OverlayRoot.tsx');
  const surface = createRoot(container);
  try {
    await act(async () => { surface.render(createElement(OverlayRoot)); await settle(); });
    assert.equal(document.activeElement, container.querySelector('input'), 'Saved typing default opens with the prompt focused');
    await act(async () => { container.querySelector<HTMLInputElement>('input')!.click(); await settle(); });
    assert.equal(harness.closes, 1, 'Clicks on overlay controls leave the window open');
    await act(async () => { container.querySelector<HTMLElement>('.overlay-root')!.click(); await settle(); });
    assert.equal(harness.closes, 2, 'Clicking a transparent area dismisses the overlay');
  } finally {
    await act(async () => surface.unmount());
  }
  const { positionOverlayAtTop } = await server.ssrLoadModule('/src/lib/overlayWindow.ts');
  harness.monitor = { size: { width: 1920, height: 1080 }, position: { x: 1920, y: -120 }, workArea: { position: { y: 32 } } };
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Linux x86_64' });
  await positionOverlayAtTop();
  assert.deepEqual(harness.positions.pop(), { x: 1920, y: -120 }, 'Linux covers the monitor, including its top panel');
  assert.deepEqual(harness.sizes.pop(), { width: 1920, height: 1080 });
  harness.maximized = true;
  await positionOverlayAtTop();
  assert.deepEqual(harness.positions, [], 'A composited maximized Linux overlay leaves placement to the compositor');
  assert.deepEqual(harness.sizes, [], 'Maximized sizing is also owned by the compositor');
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Windows NT' });
  harness.maximized = false;
  await positionOverlayAtTop();
  assert.deepEqual(harness.positions.pop(), { x: 1920, y: -120 }, 'Windows covers the current monitor at its actual origin');
  assert.deepEqual(harness.sizes.pop(), { width: 1920, height: 1080 });
  const recovery = createRoot(container);
  try {
    const props = { messages: [], setMessages() {}, onDismiss() {}, onSwitchMode() {}, onClearSession() {}, onUserActivity() {} };
    await act(async () => { recovery.render(createElement(VoiceOverlay, props)); await settle(); });
    await act(async () => { rejectRecording?.(new Error('The selected microphone is unavailable. Choose another input device.')); await settle(); });
    assert.match(container.textContent!, /Retry voice/);
    const beforeInputRecovery = starts;
    await click('Choose input device: USB microphone');
    await click('System default');
    for (let attempt = 0; attempt < 12 && starts === beforeInputRecovery; attempt++) await act(settle);
    assert.ok(starts > beforeInputRecovery, 'Selecting a working input after a microphone error restarts the stopped voice loop');
    await act(async () => { rejectRecording?.(new Error('Microphone permission was denied.')); await settle(); });
    const beforeRetry = starts;
    await act(async () => {
      const retry = container.querySelector<HTMLButtonElement>('[aria-label="Retry voice"]');
      assert.ok(retry, 'The Retry voice status is an actionable control');
      retry.click(); retry.click();
      assert.equal(starts, beforeRetry + 1, 'Retry starts capture inside the click and ignores duplicate clicks');
      await settle();
    });
    assert.match(container.textContent!, /Starting|Listening/);
    const beforeManualResume = starts;
    await click('Send voice message');
    await act(async () => { harness.replies.shift()?.({ message: { content: 'Manual voice reply' } }); await new Promise(resolve => nativeSetTimeout(resolve, 700)); });
    assert.equal(starts, beforeManualResume + 1, 'Manual send resumes listening after the reply without reopening voice mode');
    await click('Mute microphone');
    assert.equal(container.querySelector<HTMLButtonElement>('[aria-label="Send voice message"]')!.disabled, true, 'Muted microphone cannot send a recording');

  } finally { await act(async () => { recovery.unmount(); await settle(); }); }
  console.log('PASS: chat lifecycle, error recovery, outside dismissal, and desktop placement.');
} finally {
  await act(async () => { root.unmount(); await settle(); });
  globalThis.setTimeout = nativeSetTimeout;
  globalThis.clearTimeout = nativeClearTimeout;
  await server.close();
  await dom.happyDOM.close();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  Reflect.deleteProperty(globalThis, '__overlayHarness');
}
