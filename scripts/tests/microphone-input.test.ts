import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AudioRecorder } from '../../src/lib/audioRecorder.ts';
import { clearMicrophoneInputFallback, getSelectedMicrophoneInput, MICROPHONE_INPUT_CHANGED_EVENT, saveMicrophoneInput } from '../../src/lib/microphoneInput.ts';

test('capture uses the selected physical input, respects overrides and preserves system-default routing', async () => {
  const names = ['window', 'navigator'] as const;
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const values = new Map<string, string>();
  const events = new EventTarget();
  class DetailEvent extends Event { detail: unknown; constructor(type: string, options: { detail: unknown }) { super(type); this.detail = options.detail; } }
  let failStorage = false;
  const constraints: MediaStreamConstraints[] = [];
  let changes = 0;
  events.addEventListener(MICROPHONE_INPUT_CHANGED_EVENT, () => changes++);
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { if (failStorage) throw new Error('Storage unavailable'); values.set(key, value); },
  }, CustomEvent: DetailEvent, dispatchEvent: events.dispatchEvent.bind(events) } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: {
    getUserMedia: async (options: MediaStreamConstraints) => { constraints.push(options); throw new DOMException('No matching microphone', 'OverconstrainedError'); },
  } } });
  const recorder = new AudioRecorder();
  try {
    saveMicrophoneInput('web', 'usb-input');
    await assert.rejects(recorder.start(), /selected microphone is unavailable/);
    assert.deepEqual((constraints.at(-1)!.audio as MediaTrackConstraints).deviceId, { exact: 'usb-input' });
    await assert.rejects(recorder.start({ deviceId: 'headset-input' }), /Choose another input/);
    assert.deepEqual((constraints.at(-1)!.audio as MediaTrackConstraints).deviceId, { exact: 'headset-input' });
    saveMicrophoneInput('web', 'default');
    await assert.rejects(recorder.start());
    assert.equal((constraints.at(-1)!.audio as MediaTrackConstraints).deviceId, undefined);
    failStorage = true;
    saveMicrophoneInput('web', 'session-only-input');
    assert.equal(getSelectedMicrophoneInput(), 'session-only-input');
    await assert.rejects(recorder.start());
    assert.deepEqual((constraints.at(-1)!.audio as MediaTrackConstraints).deviceId, { exact: 'session-only-input' });
    saveMicrophoneInput('native', '17');
    assert.equal(getSelectedMicrophoneInput('native'), '17');
    assert.equal(getSelectedMicrophoneInput(), 'session-only-input', 'Native IDs cannot replace WebRTC device IDs');
    assert.equal(changes, 4);
  } finally {
    recorder.cancel();
    clearMicrophoneInputFallback('web'); clearMicrophoneInputFallback('native');
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else Reflect.deleteProperty(globalThis, name); });
  }
});

test('microphone mute releases capture but preserves the activated audio context until voice mode exits', async () => {
  const names = ['window', 'navigator', 'MediaRecorder', 'requestAnimationFrame', 'cancelAnimationFrame'] as const;
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  let contexts = 0, closed = 0, stopped = 0;
  class Context {
    state = 'running';
    constructor() { contexts++; }
    async close() { closed++; this.state = 'closed'; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createAnalyser() { return { fftSize: 256, smoothingTimeConstant: 0, frequencyBinCount: 128, disconnect() {} }; }
  }
  const instances: Recorder[] = [];
  class Recorder {
    onerror?: (event: Event) => void;
    constructor() { instances.push(this); }
    state = 'inactive'; static isTypeSupported() { return true; }
    start() { this.state = 'recording'; } stop() { this.state = 'inactive'; }
  }
  const fixtures = [
    { AudioContext: Context, localStorage: { getItem: () => null }, dispatchEvent() {} },
    { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() { stopped++; } }] }) } },
    Recorder, () => 1, () => {},
  ];
  const recorder = new AudioRecorder();
  try {
    names.forEach((name, i) => Object.defineProperty(globalThis, name, { configurable: true, value: fixtures[i] }));
    await recorder.start({ reuseAudioContext: true });
    recorder.cancel(true);
    assert.equal(stopped, 1, 'Mute releases the microphone track');
    assert.equal(closed, 0, 'Mute does not lose the user-activated audio context');
    await recorder.start({ reuseAudioContext: true });
    assert.equal(contexts, 1, 'Unmute reuses the activated context');
    instances[0].onerror?.(new Event('error'));
    assert.equal(recorder.getState(), 'recording', 'A late error from the muted recording must not stop the replacement recording');
    recorder.cancel();
    assert.equal(stopped, 2); assert.equal(closed, 1, 'Exiting voice mode releases every audio resource');
  } finally {
    recorder.cancel();
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else Reflect.deleteProperty(globalThis, name); });
  }
});

test('a canceled capture cannot append late audio chunks to the next voice turn', async () => {
  const names = ['window', 'navigator', 'AudioContext', 'MediaRecorder', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] as const;
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const instances: Recorder[] = [];
  let clock = 0, decodedBytes = '';
  class Context {
    state = 'running';
    async close() { this.state = 'closed'; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createAnalyser() { return { fftSize: 256, smoothingTimeConstant: 0, frequencyBinCount: 128, disconnect() {} }; }
    async decodeAudioData(bytes: ArrayBuffer) {
      decodedBytes = new TextDecoder().decode(bytes);
      return { duration: .7, numberOfChannels: 1, sampleRate: 16000, length: 11200, getChannelData: () => new Float32Array(11200).fill(.2) };
    }
  }
  class Recorder {
    state = 'inactive'; mimeType = 'audio/webm'; static isTypeSupported() { return true; }
    ondataavailable?: (event: { data: Blob }) => void; onstop?: () => void;
    constructor() { instances.push(this); }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; queueMicrotask(() => this.onstop?.()); }
  }
  const fixtures = [
    { AudioContext: Context, localStorage: { getItem: () => null }, dispatchEvent() {} },
    { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ enabled: true, stop() {} }] }) } },
    Context, Recorder, () => 1, () => {}, { now: () => clock },
  ];
  const recorder = new AudioRecorder();
  try {
    names.forEach((name, i) => Object.defineProperty(globalThis, name, { configurable: true, value: fixtures[i] }));
    const old = recorder.recordTurn();
    const canceled = assert.rejects(old, /cancel/i);
    await new Promise<void>(resolve => setImmediate(resolve));
    recorder.cancel(true); await canceled;
    const current = recorder.recordTurn();
    await new Promise<void>(resolve => setImmediate(resolve));
    instances[0].ondataavailable?.({ data: new Blob(['discarded old microphone']) });
    instances[1].ondataavailable?.({ data: new Blob(['current microphone']) });
    clock = 700;
    await recorder.stop(); await current;
    assert.equal(decodedBytes, 'current microphone', 'Only the current input reaches the finalized recording');
  } finally {
    recorder.cancel();
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else Reflect.deleteProperty(globalThis, name); });
  }
});
