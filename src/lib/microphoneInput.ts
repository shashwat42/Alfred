export type MicrophoneInputKind = 'web' | 'native';
export interface MicrophoneDevice { id: string; label: string }
export const MICROPHONE_INPUT_CHANGED_EVENT = 'alfred:microphone-input-changed';
export const MICROPHONE_READY_EVENT = 'alfred:microphone-ready';
const sessionFallback = new Map<MicrophoneInputKind, string>();
export function clearMicrophoneInputFallback(kind: MicrophoneInputKind) { sessionFallback.delete(kind); }
export const microphoneInputKey = (kind: MicrophoneInputKind) => `alfred_microphone_input_${kind}`;

/** Hardware choices belong to this installation, not the cloud account. */
export function getSelectedMicrophoneInput(kind: MicrophoneInputKind = 'web'): string {
  if (sessionFallback.has(kind)) return sessionFallback.get(kind)!;
  try { return window.localStorage.getItem(microphoneInputKey(kind)) || 'default'; }
  catch { return 'default'; }
}

export function saveMicrophoneInput(kind: MicrophoneInputKind, id: string): void {
  try { window.localStorage.setItem(microphoneInputKey(kind), id); sessionFallback.delete(kind); } catch { sessionFallback.set(kind, id); }
  window.dispatchEvent(new window.CustomEvent(MICROPHONE_INPUT_CHANGED_EVENT, { detail: { kind, id } }));
}
