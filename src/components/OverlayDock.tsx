import { useRef, useState, type FormEventHandler, type ReactNode } from 'react';
import { AudioLines, Keyboard, Loader2, MicOff, SendHorizontal, Square, X } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../auth/auth.ts';
import { androidAssistantRequest, hasAndroidAssistantBridge } from '../android/assistantBridge.ts';
import Logo from '../assets/Alfred_Logo.svg';
import './overlayDock.css';

export function OverlayGreeting() {
  const hour = new Date().getHours();
  return <p className="overlay-greeting" data-overlay-content>{hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'}! What can I do for you?</p>;
}

/** Shared controls for every desktop WebView and the Android system assistant. */
export function OverlayDock({ voice = false, input, onSubmit, onSwitchMode, onDismiss, onToggleMic, muted = false, status = 'Listening', busy = false, canSend = false, onStop, level = 0, onOpenApp }: {
  voice?: boolean; input?: ReactNode; onSubmit?: FormEventHandler<HTMLFormElement>;
  onSwitchMode: () => void; onDismiss: () => void; onToggleMic?: () => void;
  muted?: boolean; status?: string; busy?: boolean; canSend?: boolean; onStop?: () => void;
  level?: number; onOpenApp?: () => void;
}) {
  const opening = useRef(false);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState('');
  async function openApp() {
    if (opening.current) return;
    opening.current = true; setLaunching(true); setError('');
    try {
      if (onOpenApp) onOpenApp();
      else if (hasAndroidAssistantBridge()) await androidAssistantRequest('openApp');
      else if (isTauri()) await invoke('open_main_from_overlay');
      else window.location.assign('/');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not open Alfred. Please try again.'); }
    finally { opening.current = false; setLaunching(false); }
  }
  const controls = <>
    <button type="button" className="overlay-dock-logo" aria-label="Open Alfred app" aria-busy={launching} disabled={launching} onClick={() => void openApp()}><img src={Logo} alt="" /></button>
    {voice ? <>
      <button type="button" className="overlay-dock-action is-accent" aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={!muted} onClick={onToggleMic}>
        {busy ? <Loader2 className="overlay-dock-spinner" /> : muted ? <MicOff /> : <AudioLines style={{ transform: `scaleY(${.65 + Math.min(1, level * 4) * .35})` }} />}
      </button>
      <span className="overlay-dock-status" role="status">{muted ? 'Paused' : status}</span>
      <button type="button" className="overlay-dock-action" aria-label="Switch to text mode" onClick={onSwitchMode}><Keyboard /></button>
    </> : <>
      <div className="overlay-dock-input">{input}</div>
      <button type="button" className="overlay-dock-action" aria-label="Switch to voice mode" onClick={onSwitchMode}><AudioLines /></button>
      {busy && onStop ? <button type="button" className="overlay-dock-action is-accent" aria-label="Stop response" onClick={onStop}><Square /></button>
        : <button type="submit" className="overlay-dock-action is-accent" aria-label="Submit prompt" disabled={!canSend || busy}>{busy ? <Loader2 className="overlay-dock-spinner" /> : <SendHorizontal />}</button>}
    </>}
    <button type="button" className="overlay-dock-close" aria-label="Close overlay" onClick={onDismiss}><X /></button>
  </>;
  return <div className={`overlay-dock-wrap${voice ? ' is-voice' : ''}`} data-overlay-content>
    {voice ? <div className="overlay-dock">{controls}</div> : <form className="overlay-dock" onSubmit={onSubmit}>{controls}</form>}
    {error && <p className="overlay-dock-error" role="alert">{error}</p>}
  </div>;
}
