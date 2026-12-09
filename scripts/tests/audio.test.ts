import assert from "node:assert/strict";
import { test } from "node:test";
import { pcmToWav, MAX_AUDIO_BYTES } from "../../src/lib/audio.ts";
import { attachVoiceNote, toggleVoiceNote } from "../../src/lib/audioPlayback.ts";
import { boundVoiceResources } from "../../src/lib/aiChat.ts";
import { AudioRecorder } from "../../src/lib/audioRecorder.ts";
import { getAudioWaveform, WAVEFORM_BARS } from "../../src/lib/audioWaveform.ts";

test("waveform reflects recorded PCM amplitudes and reuses its cached result", async () => {
  const pcm = new Uint8Array(WAVEFORM_BARS * 2);
  const view = new DataView(pcm.buffer);
  for (let i = 0; i < WAVEFORM_BARS; i++) view.setInt16(i * 2, i < WAVEFORM_BARS / 2 ? 256 : 16384, true);
  const blob = pcmToWav(pcm, 16000);
  const pending = getAudioWaveform(blob);
  assert.equal(getAudioWaveform(blob), pending);
  const bars = await pending;
  assert.equal(bars.length, WAVEFORM_BARS);
  assert.equal(bars[0], .125);
  assert.equal(bars.at(-1), 1);
  await assert.rejects(getAudioWaveform(new Blob(["not a WAV"])), /Unsupported/);
});

test("WAV retains original PCM bytes and rejects empty, partial and oversized buffers", async () => {
  const pcm = new Uint8Array([0, 128, 255, 127]);
  const blob = pcmToWav(pcm, 16000);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()).slice(44), pcm);
  assert.throws(() => pcmToWav(new Uint8Array(), 16000));
  assert.throws(() => pcmToWav(new Uint8Array(3), 16000));
  assert.throws(() => pcmToWav(new Uint8Array(MAX_AUDIO_BYTES), 16000));
});

test("playback uses the uploaded Blob after upload, pauses/resumes locally, cleans URL on removal", async () => {
  const blob = pcmToWav(new Uint8Array([0, 128]), 16000);
  const originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL, originalFetch = globalThis.fetch;
  let revoked = 0, plays = 0, pauses = 0, loads = 0;
  URL.createObjectURL = (value) => { assert.equal(value, blob); return "blob:original"; };
  URL.revokeObjectURL = (url) => { assert.equal(url, "blob:original"); revoked++; };
  globalThis.fetch = async () => { throw new Error("Playback must not make a request"); };
  const doc = new EventTarget(), win = new EventTarget();
  const element = { src: "", paused: true, async play() { this.paused = false; plays++; }, pause() { this.paused = true; pauses++; }, removeAttribute() { this.src = ""; }, load() { loads++; } };
  try {
    const dispose = attachVoiceNote(element as unknown as HTMLAudioElement, blob, doc as Document, win as Window & typeof globalThis);
    assert.equal(element.src, "blob:original");
    await toggleVoiceNote(element as unknown as HTMLAudioElement);
    await toggleVoiceNote(element as unknown as HTMLAudioElement);
    await toggleVoiceNote(element as unknown as HTMLAudioElement);
    assert.equal(plays, 2); assert.equal(pauses, 1); assert.equal(revoked, 0);
    win.dispatchEvent(new Event("alfred:pause-playback")); assert.equal(element.paused, true);
    dispose(); assert.equal(revoked, 1); assert.equal(loads, 1); assert.equal(element.src, "");
    const prior = pauses; win.dispatchEvent(new Event("pagehide")); assert.equal(pauses, prior);
  } finally { URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; globalThis.fetch = originalFetch; }
});

test("retained recording memory is bounded while preserving message order and recent exact Blobs", () => {
  const recording = { audio: new Blob([new Uint8Array(12 * 1024 * 1024)]), durationMs: 60000 };
  const messages = Array.from({ length: 6 }, (_, i) => ({ id: String(i), role: "user" as const, timestamp: i, content: "Voice message", recording }));
  const bounded = boundVoiceResources(messages);
  assert.deepEqual(bounded.map((m) => m.id), messages.map((m) => m.id));
  assert.equal(bounded.filter((m) => m.recording).length, 4);
  assert.equal(bounded[5].recording?.audio, recording.audio);
  assert.equal(bounded[0].content, "Recording no longer available");
});

test("live microphone samples produce changing levels after resuming the audio context and reset on cancel", async () => {
  const names = ["navigator", "window", "MediaRecorder", "requestAnimationFrame", "cancelAnimationFrame"];
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const frames = new Map<number, () => void>();
  let sample = 128, sequence = 0, resumed = 0;
  class Context {
    state = "suspended";
    async resume() { this.state = "running"; resumed++; }
    async close() { this.state = "closed"; }
    createMediaStreamSource() { return { connect() {} }; }
    createAnalyser() { return { frequencyBinCount: 128, fftSize: 256, smoothingTimeConstant: .3, getByteTimeDomainData(data: Uint8Array) { data.fill(sample); } }; }
  }
  class Recorder {
    static isTypeSupported() { return true; }
    state = "inactive";
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; }
  }
  const fixtures = [
    { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } },
    { AudioContext: Context, dispatchEvent() {} }, Recorder,
    (callback: () => void) => { frames.set(++sequence, callback); return sequence; },
    (id: number) => { frames.delete(id); },
  ];
  const recorder = new AudioRecorder();
  const levels: number[] = [];
  const unsubscribe = recorder.addLevelListener(level => levels.push(level));
  const tick = () => {
    const frame = frames.entries().next().value!;
    frames.delete(frame[0]); frame[1]();
  };
  try {
    names.forEach((name, i) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: fixtures[i] }));
    await recorder.start();
    assert.equal(resumed, 1);
    tick(); assert.equal(levels.at(-1), 0);
    sample = 132; tick(); const quiet = levels.at(-1)!;
    sample = 156; tick(); assert.ok(levels.at(-1)! > quiet && quiet > 0, "Real analyser samples, not an animation timer, drive activity");
    recorder.cancel(); assert.equal(levels.at(-1), 0);
    assert.equal(frames.size, 0);
  } finally {
    recorder.cancel(); unsubscribe();
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else Reflect.deleteProperty(globalThis, name); });
  }
});

test("recording finalizes once at watchdog/stop, releases microphone, rejects duplicates and cancellation", async () => {
  const names = ["navigator", "window", "AudioContext", "MediaRecorder", "requestAnimationFrame", "cancelAnimationFrame", "performance"];
  const saved = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  let stopped = 0, clock = 0;
  class Context {
    state = "running";
    async close() { this.state = "closed"; }
    createMediaStreamSource() { return { connect() {} }; }
    createAnalyser() { return { fftSize: 0, smoothingTimeConstant: 0 }; }
    async decodeAudioData() { return { duration: .5, numberOfChannels: 1, sampleRate: 16000, length: 8000, getChannelData: () => new Float32Array(8000).fill(.2) }; }
  }
  class Recorder {
    static isTypeSupported() { return true; }
    mimeType = "audio/webm"; state = "inactive";
    ondataavailable?: (event: { data: Blob }) => void; onstop?: () => void;
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["encoded capture"]) }); queueMicrotask(() => this.onstop?.()); }
  }
  const fixtures = [
    { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped++; } }] }) } },
    { AudioContext: Context, dispatchEvent() {} }, Context, Recorder, () => 1, () => {}, { now: () => { clock += 500; return clock; } },
  ];
  const recorder = new AudioRecorder();
  try {
    names.forEach((name, i) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: fixtures[i] }));
    const states: string[] = []; recorder.addStateListener((state) => states.push(state));
    const turn = recorder.record({ maxDurationMs: 10 });
    await assert.rejects(recorder.record(), /already/);
    const result = await turn;
    assert.equal(result.audio.type, "audio/wav"); assert.equal(stopped, 1);
    assert.deepEqual(states, ["inactive", "recording", "processing", "inactive"]);
    await assert.rejects(recorder.stop(), /No active/);
    const cancelled = recorder.record();
    const rejection = assert.rejects(cancelled, /cancel/i); recorder.cancel(); await rejection;
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(stopped, 2); assert.equal(recorder.getState(), "inactive");
  } finally {
    recorder.cancel();
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else Reflect.deleteProperty(globalThis, name); });
  }
});

test("hands-free turns reuse the activated audio context and report readiness only after recording starts", async () => {
  const names = ["navigator", "window", "AudioContext", "MediaRecorder", "requestAnimationFrame", "cancelAnimationFrame", "performance"];
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const contexts: Context[] = [];
  const frames = new Map<number, () => void>();
  let gesture = true, clock = 0, frameId = 0, streams = 0, stopped = 0, resumed = 0, ready = 0, sourcesDisconnected = 0;
  class Context {
    state = "suspended";
    constructor() { contexts.push(this); }
    async resume() {
      assert.ok(gesture, "New microphone contexts cannot resume after the initiating gesture");
      this.state = "running"; resumed++;
    }
    async close() { this.state = "closed"; }
    createMediaStreamSource() { return { connect() {}, disconnect() { sourcesDisconnected++; } }; }
    createAnalyser() { return { frequencyBinCount: 128, fftSize: 256, smoothingTimeConstant: 0, disconnect() {}, getByteTimeDomainData(data: Uint8Array) { data.fill(148); } }; }
    async decodeAudioData() { return { duration: .7, numberOfChannels: 1, sampleRate: 16000, length: 11200, getChannelData: () => new Float32Array(11200).fill(.2) }; }
  }
  class Recorder {
    static isTypeSupported() { return true; }
    state = "inactive"; mimeType = "audio/webm";
    ondataavailable?: (event: { data: Blob }) => void; onstop?: () => void;
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["recorded speech"]) }); queueMicrotask(() => this.onstop?.()); }
  }
  const fixtures = [
    { mediaDevices: { getUserMedia: async () => { gesture = false; streams++; return { getTracks: () => [{ stop() { stopped++; } }] }; } } },
    { AudioContext: Context, dispatchEvent() {} }, Context, Recorder,
    (callback: () => void) => { frames.set(++frameId, callback); return frameId; },
    (id: number) => { frames.delete(id); }, { now: () => clock },
  ];
  const recorder = new AudioRecorder();
  const levels: number[] = [];
  const unsubscribe = recorder.addLevelListener(level => levels.push(level));
  try {
    names.forEach((name, i) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: fixtures[i] }));
    for (let turn = 0; turn < 3; turn++) {
      const before = ready;
      const recording = recorder.recordTurn({ onRecordingStarted: () => { assert.equal(recorder.getState(), "recording"); ready++; } });
      assert.equal(ready, before, "Permission/startup awaits must finish before reporting Listening");
      await new Promise<void>(resolve => setImmediate(resolve));
      assert.equal(ready, before + 1);
      const frame = frames.entries().next().value!; frames.delete(frame[0]); frame[1]();
      assert.ok(levels.at(-1)! > 0, "Microphone waveform remains live after each reply");
      clock += 700;
      await recorder.stop(); await recording;
      assert.equal(contexts[0].state, "running", "The activated capture context survives reply generation");
      assert.equal(frames.size, 0, "Reply generation does not leave a metering loop running");
      assert.equal(stopped, turn + 1, "Microphone tracks are released between turns");
    }
    assert.equal(streams, 3); assert.equal(resumed, 1); assert.equal(ready, 3);
    assert.equal(sourcesDisconnected, 3);
    recorder.cancel();
    assert.equal(contexts[0].state, "closed", "Exiting closes the retained context");
    assert.equal(levels.at(-1), 0);
  } finally {
    recorder.cancel(); unsubscribe();
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else Reflect.deleteProperty(globalThis, name); });
  }
});

test("a suspended microphone context times out without reporting that recording started", async () => {
  const names = ["navigator", "window", "setTimeout", "clearTimeout"];
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  let timeout: (() => void) | undefined, ready = false, closed = false, stopped = 0;
  class Context {
    state = "suspended";
    resume() { return new Promise<void>(() => {}); }
    async close() { this.state = "closed"; closed = true; }
  }
  const fixtures = [
    { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { stopped++; } }] }) } },
    { AudioContext: Context, dispatchEvent() {} },
    (callback: () => void, delay: number) => { assert.equal(delay, 10000); timeout = callback; return 1; },
    () => {},
  ];
  const recorder = new AudioRecorder();
  try {
    names.forEach((name, i) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: fixtures[i] }));
    const capture = recorder.recordTurn({ onRecordingStarted: () => { ready = true; } });
    const failed = assert.rejects(capture, /could not resume/);
    await Promise.resolve();
    assert.ok(timeout); timeout(); await failed;
    assert.equal(ready, false);
    assert.equal(recorder.getState(), "error");
    assert.equal(stopped, 1); assert.equal(closed, true);
  } finally {
    recorder.cancel();
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else Reflect.deleteProperty(globalThis, name); });
  }
});
