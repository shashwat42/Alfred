import { MicrophoneControls } from "../components/MicrophoneControls.tsx";
import { useMicrophoneInput } from "../hooks/useMicrophoneInput.ts";
import { getSavedOverlayMode } from "../lib/overlayMode.ts";
import { ErrorNotice } from "../components/reliability/Notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { OverlayDock, OverlayGreeting } from "../components/OverlayDock.tsx";
import { AUTH_CHANGE_EVENT, AUTH_STORAGE_KEY, getSession } from "../auth/auth.ts";
import { SafeMarkdown } from "../components/SafeMarkdown.tsx";
import { boundVoiceResources, buildSafeChatContext, MAX_MESSAGE_CHAR_LIMIT, sendChatMessage, type ChatMessage } from "../lib/aiChat.ts";
import { ensureToken } from "../lib/api.ts";
import { audioRecorder } from "../lib/audioRecorder.ts";
import { VoiceNote } from "../components/VoiceNote.tsx";
import type { RecordingResult } from "../types/audio.ts";
import { getSilenceTimeout } from "../lib/voicePreferences.ts";
import { ASSISTANT_VOICE_LEVEL_EVENT, androidAssistantRequest, announceAndroidActions, hasAndroidAssistantBridge } from "./assistantBridge.ts";
import { recordAssistantSpeech } from "./voiceCapture.ts";
import "./androidAssistant.css";

type State = "Ready" | "Preparing voice" | "Listening" | "Preparing audio" | "Thinking" | "Speaking" | "Paused";
let messageSequence = 0;
const messageId = () => `${Date.now()}-${++messageSequence}`;

/** Dedicated document inside Android's system-assistant session. No Tauri IPC or stored conversation. */
export default function AndroidAssistantApp() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const history = useRef<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState("");
  const [state, setState] = useState<State>("Ready");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [retryPrompt, setRetryPrompt] = useState<string | null>(null);
  const [voice, setVoice] = useState(() => getSavedOverlayMode() === "voice");
  const voiceRef = useRef(false);
  const [micMuted, setMicMuted] = useState(false);
  const micMutedRef = useRef(false);
  const micRevision = useRef(0);
  const generation = useRef(0);
  const conversationRevision = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const nearLatest = useRef(true);
  const account = useRef(getSession()?.account.id);
  const speechDone = useRef<(() => void) | null>(null);
  const bridgeAvailable = hasAndroidAssistantBridge();
  const microphone = useMicrophoneInput({ native: bridgeAvailable, onDeviceChange: () => {
    micRevision.current++;
    audioRecorder.cancel(true);
    if (hasAndroidAssistantBridge()) void androidAssistantRequest("cancelVoice").catch(() => {});
  } });

  const stop = useCallback(() => {
    voiceRef.current = false;
    generation.current++;
    abort.current?.abort();
    audioRecorder.cancel();
    if (hasAndroidAssistantBridge()) void androidAssistantRequest("cancelVoice").catch(() => {});
    window.speechSynthesis?.cancel();
    speechDone.current?.();
    speechDone.current = null;
    busyRef.current = false;
    micMutedRef.current = false; setMicMuted(false);
    setVoice(false); setBusy(false); setState("Ready"); setAudioLevel(0);
  }, []);

  useEffect(() => {
    const onAccount = () => {
      const next = getSession()?.account.id;
      if (account.current && account.current !== next) {
        stop(); history.current = []; setMessages([]); setRetryPrompt(null);
        setError("Your account changed. This conversation was cleared.");
      }
      account.current = next;
    };
    const onStorage = (event: StorageEvent) => { if (event.key === AUTH_STORAGE_KEY || event.key === null) onAccount(); };
    const onLevel = (event: Event) => { if (voiceRef.current) setAudioLevel((event as CustomEvent<number>).detail); };
    window.addEventListener("storage", onStorage);
    window.addEventListener(AUTH_CHANGE_EVENT, onAccount);
    window.addEventListener("pagehide", stop);
    window.addEventListener(ASSISTANT_VOICE_LEVEL_EVENT, onLevel);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(AUTH_CHANGE_EVENT, onAccount);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener(ASSISTANT_VOICE_LEVEL_EVENT, onLevel);
      stop(); history.current = [];
    };
  }, [stop]);

  useEffect(() => {
    const pane = list.current;
    if (pane && nearLatest.current) pane.scrollTo({ top: pane.scrollHeight, behavior: "smooth" });
  }, [messages, state]);

  const send = async (raw: string, recording?: RecordingResult): Promise<string> => {
    const revision = conversationRevision.current;
    const text = raw.trim();
    recording ??= history.current.at(-1)?.error && history.current.at(-1)?.content === text ? history.current.at(-1)?.recording : undefined;
    if (!text || busyRef.current) return "";
    if (text.length > MAX_MESSAGE_CHAR_LIMIT) throw new Error(`Keep messages under ${MAX_MESSAGE_CHAR_LIMIT} characters.`);
    busyRef.current = true; setBusy(true); setState("Thinking"); setError("");
    const controller = new AbortController(); abort.current = controller;
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, 45000);
    const previous = history.current.filter((message, index, all) => !(index === all.length - 1 && message.error && message.content === text));
    try {
      await ensureToken();
      if (timedOut) throw new Error("Alfred took too long to respond. Retry your question.");
      if (controller.signal.aborted || revision !== conversationRevision.current) return "";
      const expectedAccountId = getSession()?.account.id;
      if (!expectedAccountId) throw new Error("Open Alfred to connect or sign in, then try again.");
      account.current = expectedAccountId;
      const failed = history.current.at(-1);
      const user: ChatMessage = { id: failed?.error && failed.content === text ? failed.id : messageId(), role: "user", content: text, recording, timestamp: Date.now() };
      history.current = boundVoiceResources([...previous, user]); setMessages(history.current);
      const response = await sendChatMessage(buildSafeChatContext(previous, text), controller.signal, { preserveAccount: true, expectedAccountId, recording, requestId: user.id });
      if (revision !== conversationRevision.current || controller.signal.aborted || expectedAccountId !== getSession()?.account.id) return "";
      if (!response.message?.content?.trim()) throw new Error("Alfred returned an empty response. Please retry your question.");
      history.current = [...history.current, { id: messageId(), role: "assistant", content: response.message.content, timestamp: Date.now() }];
      setMessages(history.current);
      setRetryPrompt(null);
      if (response.actionsExecuted?.length) announceAndroidActions(expectedAccountId, response.actionsExecuted.map((action) => action.type));
      return response.message.content;
    } catch (err) {
      if (revision === conversationRevision.current && (!controller.signal.aborted || timedOut)) {
        history.current = history.current.map((message) => message.role === "user" && message === history.current[history.current.length - 1] ? { ...message, error: "not sent" } : message);
        setMessages(history.current);
        setRetryPrompt(text);
        if (timedOut) throw new Error("Alfred took too long to respond. Retry your question.", { cause: err });
        throw err;
      }
      return "";
    } finally {
      clearTimeout(timer);
      if (abort.current === controller) { abort.current = null; busyRef.current = false; setBusy(false); setState("Ready"); }
    }
  };

  const toggleVoice = async (savedPrompt?: string) => {
    if (voiceRef.current) { stop(); return; }
    if (busyRef.current) return;
    const turn = ++generation.current;
    voiceRef.current = true; setVoice(true); setError(""); setState("Preparing voice");
    const current = () => voiceRef.current && turn === generation.current;
    try {
      let nextPrompt = savedPrompt;
      while (current()) {
        if (micMutedRef.current) {
          setState("Paused");
          await new Promise((resolve) => setTimeout(resolve, 100));
          continue;
        }
        let recording: RecordingResult | undefined = nextPrompt ? history.current.at(-1)?.recording : undefined;
        let text = nextPrompt;
        nextPrompt = undefined;
        if (!text) {
          setState("Listening");
          const recordingRevision = micRevision.current;
          let audio: RecordingResult;
          try { audio = await recordAssistantSpeech(getSilenceTimeout()); }
          catch (err) { if (current() && recordingRevision !== micRevision.current) continue; throw err; }
          if (!current()) break;
          if (micMutedRef.current || recordingRevision !== micRevision.current) continue;
          recording = audio;
          text = "Voice message";
        }
        const reply = await send(text, recording);
        if (!current()) break;
        if (reply && "speechSynthesis" in window) {
          setState("Speaking");
          await new Promise<void>((resolve) => {
            speechDone.current = resolve;
            const utterance = new SpeechSynthesisUtterance(reply);
            utterance.onend = utterance.onerror = () => { speechDone.current = null; resolve(); };
            window.speechSynthesis.speak(utterance);
          });
        }
      }
    } catch (err) {
      if (current()) {
        stop(); setVoice(true); setState("Paused");
        setError(err instanceof Error ? err.message : "Voice failed. Please retry.");
      }
    } finally { if (turn === generation.current) stop(); }
  };

  const startVoiceRef = useRef(toggleVoice);
  useEffect(() => { startVoiceRef.current = toggleVoice; });
  useEffect(() => {
    if (getSavedOverlayMode() === "voice") void startVoiceRef.current();
  }, []);
  useEffect(() => audioRecorder.addLevelListener(setAudioLevel), []);

  const dismiss = () => {
    stop();
    void androidAssistantRequest("dismiss").catch((err: unknown) => setError(err instanceof Error ? err.message : "Android action failed."));
  };
  const toggleMic = () => {
    if (!voiceRef.current) { void toggleVoice(); return; }
    const muted = !micMutedRef.current;
    micRevision.current++;
    micMutedRef.current = muted; setMicMuted(muted); setAudioLevel(0);
    if (muted && (state === "Listening" || state === "Preparing voice")) {
      audioRecorder.cancel(true);
      if (hasAndroidAssistantBridge()) void androidAssistantRequest("cancelVoice").catch(() => {});
      setState("Paused");
    }
  };
  const sendVoice = async () => {
    if (!voiceRef.current || micMutedRef.current || state !== "Listening") return;
    const turn = generation.current;
    const revision = micRevision.current;
    try {
      if (hasAndroidAssistantBridge()) {
        const result = await androidAssistantRequest("finishVoice");
        if (turn !== generation.current || revision !== micRevision.current) return;
        if (!result.submitted) return; // Permission or microphone startup is still pending.
      } else {
        if (!audioRecorder.isRecording()) return;
        void audioRecorder.stop().catch(() => {});
      }
      setState(previous => previous === "Listening" ? "Preparing audio" : previous);
    } catch (err) { if (turn === generation.current) setError(err instanceof Error ? err.message : "Could not send voice. Please retry."); }
  };
  const clearChat = () => {
    conversationRevision.current++; micRevision.current++;
    abort.current?.abort();
    audioRecorder.cancel();
    if (hasAndroidAssistantBridge()) void androidAssistantRequest("cancelVoice").catch(() => {});
    window.speechSynthesis?.cancel(); speechDone.current?.(); speechDone.current = null;
    history.current = []; setMessages([]); setPrompt(""); setRetryPrompt(null); setError("");
  };
  return <main className={`android-assistant${voice ? " is-voice" : ""}`} aria-label="Alfred floating assistant" onClick={event => {
    if (bridgeAvailable && !(event.target as Element).closest("[data-overlay-content]")) dismiss();
  }}>
    {messages.length === 0 && !busy && <OverlayGreeting />}
    <OverlayDock voice={voice} canSendVoice={state === "Listening" && !micMuted} onSendVoice={() => void sendVoice()} onClearChat={clearChat} microphoneControls={voice ? <MicrophoneControls muted={micMuted || state === "Paused"}
      onToggleMute={toggleMic} devices={microphone.devices} selectedDevice={microphone.selectedDevice} onSelectDevice={microphone.selectDevice}
      onRefresh={() => void microphone.refresh()} loading={microphone.loading} error={microphone.error} /> : undefined} onDismiss={dismiss} onSwitchMode={() => { if (voice) stop(); else if (!busyRef.current) void toggleVoice(); }}
      onToggleMic={toggleMic} muted={micMuted || state === "Paused"} level={audioLevel}
      status={state} busy={busy || state === "Preparing voice" || state === "Preparing audio"}
      canSend={Boolean(prompt.trim())} onStop={stop}
      onSubmit={event => {
        event.preventDefault(); if (voice || busyRef.current || !prompt.trim()) return;
        const text = prompt; setPrompt("");
        void send(text).catch((err: unknown) => { setPrompt(text); setError(err instanceof Error ? err.message : "Could not connect. Check your network and try again."); });
      }} input={<input autoFocus={!voice} aria-label="Ask Alfred" placeholder="Ask Alfred" maxLength={MAX_MESSAGE_CHAR_LIMIT} value={prompt} onChange={event => setPrompt(event.target.value)} disabled={voice} />} />
    <ErrorNotice message={error || (!bridgeAvailable ? "Assistant preview only. Install the Android app to use system controls." : null)} title="Assistant unavailable" retry={bridgeAvailable && error && !busy ? () => {
      if (voice) { void toggleVoice(retryPrompt ?? undefined); }
      else if (retryPrompt) { void send(retryPrompt).catch((err: unknown) => setError(err instanceof Error ? err.message : "Please retry.")); }
      else setError("");
    } : undefined} />
    <div className="android-assistant-messages" ref={list} onScroll={() => {
      const pane = list.current;
      if (pane) nearLatest.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 80;
    }} role="log" aria-label="Conversation" data-overlay-conversation tabIndex={0}>
      {(messages.length > 0 || busy || state === "Preparing audio") && <div className="android-assistant-thread" data-overlay-messages>
      {messages.map((message) => <article key={message.id} data-overlay-content className={`android-assistant-message is-${message.role}`} aria-label={message.role === "user" ? "You" : "Alfred"}>{message.role === "assistant" ? <SafeMarkdown content={message.content} /> : <p>{message.recording ? <VoiceNote recording={message.recording} /> : message.content}</p>}</article>)}
      {messages.length === 0 && (busy || state === "Preparing audio") && <div className="android-assistant-thinking" role="status" data-overlay-content><Sparkles size={14} />{state === "Preparing audio" ? "Preparing audio…" : "Alfred is thinking…"}</div>}
      </div>}
    </div>
  </main>;
}
