import { Check, CircleAlert, Loader2, MicOff } from 'lucide-react';
import { VoiceWaveform } from './VoiceWaveform.tsx';
import './voiceListeningStatus.css';

export type VoiceStatusStyle = 'strip' | 'badge' | 'caption';

/** Input levels drive the signal; state labels are kept clear of the animation. */
export function VoiceListeningStatus({ level = 0, active = false, label = 'Listening', className = '', state = active ? 'listening' : 'idle', variant = 'badge' }: {
  level?: number; active?: boolean; label?: string; className?: string; variant?: VoiceStatusStyle;
  state?: 'idle' | 'listening' | 'busy' | 'speaking' | 'muted' | 'error';
}) {
  const amplitude = active && Number.isFinite(level) ? Math.sqrt(Math.max(0, Math.min(1, level))) : 0;
  const wave = <svg className="voice-listening-waveform" viewBox="0 0 140 44" preserveAspectRatio="none" fill="none" aria-hidden="true">
    {Array.from({ length: 23 }, (_, index) => {
      const x = 4 + index * 6;
      const envelope = .3 + .7 * Math.sin((index + 1) / 24 * Math.PI);
      const shape = .45 + .55 * Math.abs(Math.sin(index * 1.73 + .5));
      const height = 3 + amplitude * 35 * envelope * shape;
      return <line key={index} x1={x} x2={x} y1={22 - height / 2} y2={22 + height / 2} />;
    })}
  </svg>;
  const signal = active ? wave : state === 'busy' ? <span className="voice-state-dots" aria-hidden="true"><i/><i/><i/></span>
    : state === 'muted' ? <MicOff aria-hidden="true"/> : state === 'error' ? <CircleAlert aria-hidden="true"/> : <span className="voice-state-ready" aria-hidden="true"/>;
  const badgeIcon = active ? <VoiceWaveform level={level} active /> : state === 'busy' ? <Loader2 className="voice-state-spinner" aria-hidden="true"/>
    : state === 'muted' ? <MicOff aria-hidden="true"/> : state === 'error' ? <CircleAlert aria-hidden="true"/> : <Check aria-hidden="true"/>;
  return <span className={`voice-listening-status voice-status-${variant} ${className}`} role="status" data-active={active} data-state={state}>
    <span className="voice-state-visual">{variant === 'badge' ? badgeIcon : signal}</span>
    <span className="voice-listening-label">{label}</span>
  </span>;
}
