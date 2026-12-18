import { useLayoutEffect, useRef, useState, type FormEventHandler, type ReactNode } from 'react';
import { AudioLines, Keyboard, Loader2, MicOff, SendHorizontal, Square, Trash2, X } from 'lucide-react';
import { VoiceListeningStatus, type VoiceStatusStyle } from './VoiceListeningStatus.tsx';
import './overlayDock.css';

export function OverlayGreeting() {
  const hour = new Date().getHours();
  return <p className="overlay-greeting" data-overlay-content>{hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'}! What can I do for you?</p>;
}

/** Shared controls for every desktop WebView and the Android system assistant. */
export function OverlayDock({ voice = false, input, onSubmit, onSwitchMode, onDismiss, onToggleMic, muted = false, status = 'Listening', busy = false, canSend = false, onStop, level = 0, microphoneControls, onClearChat, onRetryVoice, onSendVoice, canSendVoice = false, statusStyle = 'badge' }: {
  voice?: boolean; input?: ReactNode; onSubmit?: FormEventHandler<HTMLFormElement>;
  onSwitchMode: () => void; onDismiss: () => void; onToggleMic?: () => void;
  muted?: boolean; status?: string; busy?: boolean; canSend?: boolean; onStop?: () => void;
  onSendVoice?: () => void; canSendVoice?: boolean;
  level?: number; microphoneControls?: ReactNode; onClearChat?: () => void; onRetryVoice?: () => void; statusStyle?: VoiceStatusStyle;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  useLayoutEffect(() => {
    const element = wrap.current;
    if (!element) return;
    const measure = () => setAvailableWidth(element.getBoundingClientRect().width);
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  // Keep the controls' proportions, scaling the entire dock only below its usable width.
  const minimumWidth = 470;
  const layoutWidth = Math.max(minimumWidth, availableWidth);
  const scale = availableWidth > 0 ? Math.min(1, availableWidth / layoutWidth) : 1;
  const dockStyle = { width: layoutWidth, transform: `scale(${scale})`, transformOrigin: 'top left' };
  const voiceStatus = <VoiceListeningStatus variant={statusStyle} className="overlay-dock-status" level={level} active={!muted && !busy && (status === 'Listening' || status === 'Speaking')} state={muted ? 'muted' : busy ? 'busy' : /error|retry/i.test(status) ? 'error' : status === 'Speaking' ? 'speaking' : status === 'Listening' ? 'listening' : 'idle'} label={muted ? 'Mic muted' : status} />;
  const controls = <>
    {voice ? <>
      <div className="overlay-dock-input overlay-dock-voice-input">
      {microphoneControls ?? <button type="button" className="overlay-dock-action is-accent" aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={!muted} onClick={onToggleMic}>
        {busy ? <Loader2 className="overlay-dock-spinner" /> : muted ? <MicOff /> : <AudioLines style={{ transform: `scaleY(${.65 + Math.min(1, level * 4) * .35})` }} />}
      </button>}
      {onRetryVoice && !muted ? <button type="button" className="overlay-dock-retry" aria-label="Retry voice" title="Retry voice" onClick={onRetryVoice}>
        {voiceStatus}
      </button> : voiceStatus}
      </div>
      <button type="button" className="overlay-dock-action is-accent" aria-label="Send voice message" title="Send voice message" disabled={!canSendVoice || muted || busy} onClick={onSendVoice}><SendHorizontal /></button>
      <button type="button" className="overlay-dock-action" aria-label="Switch to text mode" onClick={onSwitchMode}><Keyboard /></button>
    </> : <>
      <div className="overlay-dock-input">{input}</div>
      {busy && onStop ? <button type="button" className="overlay-dock-action is-accent" aria-label="Stop response" onClick={onStop}><Square /></button>
        : <button type="submit" className="overlay-dock-action is-accent" aria-label="Submit prompt" disabled={!canSend || busy}>{busy ? <Loader2 className="overlay-dock-spinner" /> : <SendHorizontal />}</button>}
      <button type="button" className="overlay-dock-action" aria-label="Switch to voice mode" onClick={onSwitchMode}><AudioLines /></button>
    </>}
    {onClearChat && <button type="button" className="overlay-dock-action overlay-dock-clear" aria-label="Clear chat" title="Clear chat" onClick={onClearChat}><Trash2 /></button>}
    <button type="button" className="overlay-dock-close" aria-label="Close overlay" onClick={onDismiss}><X /></button>
  </>;
  return <div ref={wrap} style={{ height: 62 * scale }} className={`overlay-dock-wrap${voice ? ' is-voice' : ''}${microphoneControls ? ' has-microphone-controls' : ''}${onClearChat ? ' has-clear-chat' : ''} state-style-${statusStyle}`} data-overlay-content>
    {voice ? <div className="overlay-dock" style={dockStyle}>{controls}</div> : <form className="overlay-dock" style={dockStyle} onSubmit={onSubmit}>{controls}</form>}
  </div>;
}
