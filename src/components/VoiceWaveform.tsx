/** Live microphone level, rather than a looping decorative animation. */
export function VoiceWaveform({ level = 0, active = false }: { level?: number; active?: boolean }) {
  const amplitude = active && Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  // Perceptual gain makes quiet speech visible without changing recording/VAD.
  const scale = 0.4 + Math.sqrt(amplitude) * 0.95;
  return <svg className="voice-waveform" viewBox="0 0 40 40" fill="none" aria-hidden="true" data-active={active}>
    {[8, 18, 26, 18, 8].map((height, index) => {
      const x = 6 + index * 7;
      return <line key={x} x1={x} x2={x} y1={20 - height * scale / 2} y2={20 + height * scale / 2}
        stroke="currentColor" strokeWidth="3" strokeLinecap="round" />;
    })}
  </svg>;
}
