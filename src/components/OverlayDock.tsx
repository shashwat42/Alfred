import type { FormEventHandler, ReactNode } from 'react';
import { AudioLines, Keyboard, Loader2, MicOff, SendHorizontal, Square, Trash2, X } from 'lucide-react';
import { VoiceListeningStatus, type VoiceStatusStyle } from './VoiceListeningStatus.tsx';
import './overlayDock.css';

export function OverlayGreeting() {
  const hour = new Date().getHours();
  return <p className="overlay-greeting" data-overlay-content>{hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'}! What can I do for you?</p>;
}

/** Shared controls for every desktop WebView and the Android system assistant. */
export function OverlayDock({ voice = false, input, onSubmit, onSwitchMode, onDismiss, onToggleMic, muted = false, status = 'Listening', busy = false, canSend = false, onStop, level = 0, microphoneControls, onClearChat, statusStyle = 'badge' }: {
  voice?: boolean; input?: ReactNode; onSubmit?: FormEventHandler<HTMLFormElement>;
  onSwitchMode: () => void; onDismiss: () => void; onToggleMic?: () => void;
  muted?: boolean; status?: string; busy?: boolean; canSend?: boolean; onStop?: () => void;
  level?: number; microphoneControls?: ReactNode; onClearChat?: () => void; statusStyle?: VoiceStatusStyle;
}) {
  const controls = <>
    {voice ? <>
      {microphoneControls ?? <button type="button" className="overlay-dock-action is-accent" aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={!muted} onClick={onToggleMic}>
        {busy ? <Loader2 className="overlay-dock-spinner" /> : muted ? <MicOff /> : <AudioLines style={{ transform: `scaleY(${.65 + Math.min(1, level * 4) * .35})` }} />}
      </button>}
      <VoiceListeningStatus variant={statusStyle} className="overlay-dock-status" level={level} active={!muted && !busy && (status === 'Listening' || status === 'Speaking')} state={muted ? 'muted' : busy ? 'busy' : /error|retry/i.test(status) ? 'error' : status === 'Speaking' ? 'speaking' : status === 'Listening' ? 'listening' : 'idle'} label={muted ? 'Mic muted' : status} />
      <button type="button" className="overlay-dock-action" aria-label="Switch to text mode" onClick={onSwitchMode}><Keyboard /></button>
    </> : <>
      <div className="overlay-dock-input">{input}</div>
      <button type="button" className="overlay-dock-action" aria-label="Switch to voice mode" onClick={onSwitchMode}><AudioLines /></button>
      {busy && onStop ? <button type="button" className="overlay-dock-action is-accent" aria-label="Stop response" onClick={onStop}><Square /></button>
        : <button type="submit" className="overlay-dock-action is-accent" aria-label="Submit prompt" disabled={!canSend || busy}>{busy ? <Loader2 className="overlay-dock-spinner" /> : <SendHorizontal />}</button>}
    </>}
    {onClearChat && <button type="button" className="overlay-dock-action overlay-dock-clear" aria-label="Clear chat" title="Clear chat" onClick={onClearChat}><Trash2 /></button>}
    <button type="button" className="overlay-dock-close" aria-label="Close overlay" onClick={onDismiss}><X /></button>
  </>;
  return <div className={`overlay-dock-wrap${voice ? ' is-voice' : ''}${microphoneControls ? ' has-microphone-controls' : ''}${onClearChat ? ' has-clear-chat' : ''} state-style-${statusStyle}`} data-overlay-content>
    {voice ? <div className="overlay-dock">{controls}</div> : <form className="overlay-dock" onSubmit={onSubmit}>{controls}</form>}
  </div>;
}
