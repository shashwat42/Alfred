import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Mic, MicOff } from 'lucide-react';
import './microphoneControls.css';

import type { MicrophoneDevice } from '../lib/microphoneInput.ts';

/** Presentation-only controls. The caller owns capture, mute and device selection. */
export function MicrophoneControls({ muted, onToggleMute, devices, selectedDevice, onSelectDevice, onRefresh, loading = false, error = '' }: {
  muted: boolean; onToggleMute: () => void; devices: MicrophoneDevice[];
  selectedDevice: string; onSelectDevice: (id: string) => void; onRefresh?: () => void; loading?: boolean; error?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const selected = devices.find(device => device.id === selectedDevice)?.label ?? 'System default';
  return <div className={`microphone-controls${muted ? ' is-muted' : ''}`} ref={root} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
  }}>
    <button type="button" className="microphone-mute" aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={muted} title={muted ? 'Unmute microphone' : 'Mute microphone'} onClick={onToggleMute}>{muted ? <MicOff /> : <Mic />}</button>
    <button ref={trigger} type="button" className="microphone-device-trigger" aria-label={`Choose input device: ${selected}`} aria-expanded={open} aria-controls={menuId} title={`Input: ${selected}`} onClick={() => { if (!open) onRefresh?.(); setOpen(!open); }}><ChevronDown /></button>
    {open && <div className="microphone-device-menu" id={menuId}>
      <p>Microphone input</p>
      {loading && <small role="status">Checking microphones…</small>}
      {error && <small role="status">{error}</small>}
      <div role="group" aria-label="Microphone input devices">{devices.map(device => <button type="button" key={device.id} aria-pressed={device.id === selectedDevice} onClick={() => { onSelectDevice(device.id); setOpen(false); trigger.current?.focus(); }}><Mic /><span>{device.label}</span>{device.id === selectedDevice && <Check className="microphone-selected" />}</button>)}</div>
      <small>{muted ? 'Microphone muted · Voice mode stays on' : 'Changing input keeps voice mode on'}</small>
    </div>}
  </div>;
}
