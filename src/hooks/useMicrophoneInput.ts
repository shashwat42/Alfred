import { useCallback, useEffect, useRef, useState } from 'react';
import { androidAssistantRequest } from '../android/assistantBridge.ts';
import { clearMicrophoneInputFallback, getSelectedMicrophoneInput, microphoneInputKey, MICROPHONE_INPUT_CHANGED_EVENT, MICROPHONE_READY_EVENT, saveMicrophoneInput, type MicrophoneDevice, type MicrophoneInputKind } from '../lib/microphoneInput.ts';

const systemDefault: MicrophoneDevice = { id: 'default', label: 'System default' };

export function useMicrophoneInput({ native = false, onDeviceChange }: { native?: boolean; onDeviceChange?: () => void } = {}) {
  const kind: MicrophoneInputKind = native ? 'native' : 'web';
  const [selectedDevice, setSelectedDevice] = useState(() => getSelectedMicrophoneInput(kind));
  const selectedRef = useRef(selectedDevice);
  const changeRef = useRef(onDeviceChange);
  const [devices, setDevices] = useState<MicrophoneDevice[]>([systemDefault]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef({ generation: 0 });
  useEffect(() => { changeRef.current = onDeviceChange; });

  const refresh = useCallback(async () => {
    const revision = ++request.current.generation;
    setLoading(true);
    try {
      let inputs: MicrophoneDevice[];
      if (native) {
        const result = await androidAssistantRequest('inputDevices');
        if (!Array.isArray(result.devices)) throw new Error('Input device selection is unavailable.');
        inputs = result.devices.filter((value): value is MicrophoneDevice => typeof value?.id === 'string' && typeof value?.label === 'string');
      } else {
        if (!navigator.mediaDevices?.enumerateDevices) throw new Error('This device uses the system microphone. Input selection is unavailable here.');
        inputs = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default')
          .map((device, index) => ({ id: device.deviceId, label: device.label || `Microphone ${index + 1}` }));
      }
      if (revision !== request.current.generation) return;
      const unique = Array.from(new Map(inputs.map(device => [device.id, device])).values());
      const selected = selectedRef.current;
      // Browsers can hide IDs before permission. Preserve the saved choice and let
      // capture report an unavailable device, rather than silently changing input.
      if (selected !== 'default' && !unique.some(device => device.id === selected)) unique.push({ id: selected, label: 'Previously selected microphone (unavailable)' });
      setDevices([systemDefault, ...unique]); setError('');
    } catch (err) {
      if (revision === request.current.generation) setError(err instanceof Error ? err.message : 'Could not list microphones. Try again.');
    } finally { if (revision === request.current.generation) setLoading(false); }
  }, [native]);

  useEffect(() => {
    const pending = request.current;
    let disposed = false;
    const apply = (id: string) => {
      if (selectedRef.current === id) return;
      selectedRef.current = id; setSelectedDevice(id); changeRef.current?.();
    };
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ kind: MicrophoneInputKind; id: string }>).detail;
      if (detail?.kind === kind && typeof detail.id === 'string') apply(detail.id);
    };
    const storage = (event: StorageEvent) => { if (event.key === microphoneInputKey(kind) || event.key === null) { clearMicrophoneInputFallback(kind); apply(getSelectedMicrophoneInput(kind)); } };
    const update = () => { void refresh(); };
    queueMicrotask(() => { if (!disposed) update(); });
    navigator.mediaDevices?.addEventListener?.('devicechange', update);
    window.addEventListener(MICROPHONE_INPUT_CHANGED_EVENT, changed);
    window.addEventListener(MICROPHONE_READY_EVENT, update);
    window.addEventListener('focus', update);
    window.addEventListener('storage', storage);
    return () => {
      disposed = true; pending.generation++;
      navigator.mediaDevices?.removeEventListener?.('devicechange', update);
      window.removeEventListener(MICROPHONE_INPUT_CHANGED_EVENT, changed);
      window.removeEventListener(MICROPHONE_READY_EVENT, update);
      window.removeEventListener('focus', update);
      window.removeEventListener('storage', storage);
    };
  }, [kind, refresh]);

  const selectDevice = useCallback((id: string) => { saveMicrophoneInput(kind, id); }, [kind]);
  return { devices, selectedDevice, selectDevice, refresh, error, loading };
}
