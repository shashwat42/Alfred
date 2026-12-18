export type RecordingState = "inactive" | "recording" | "processing" | "error";

export type VoiceModeState =
  | "off"
  | "starting"
  | "listening"
  | "transcribing"
  | "thinking"
  | "error";

export type AudioRecorderErrorCode =
  | "PERMISSION_DENIED"
  | "NO_DEVICE"
  | "EMPTY_AUDIO"
  | "UNSUPPORTED"
  | "RECORDING_TIMEOUT"
  | "BUSY"
  | "UNKNOWN";

export class AudioRecorderError extends Error {
  public readonly code: AudioRecorderErrorCode;

  constructor(code: AudioRecorderErrorCode, message: string) {
    super(message);
    this.name = "AudioRecorderError";
    this.code = code;
  }
}

export interface AudioRecorderConfig {
  deviceId?: string;
  maxDurationMs?: number; // Defaults to 60000ms (60s)
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
  enableSilenceDetection?: boolean;
  speechThreshold?: number; // RMS threshold to register speech (default: 0.035)
  silenceDurationMs?: number; // Silence duration to conclude turn (default: 1500ms)
  minSpeechDurationMs?: number; // Audible speech before silence can trigger (default: 120ms)
  onTurnDetected?: () => void;
  reuseAudioContext?: boolean; // Retain the activated context between hands-free turns; cancel() closes it.
  onRecordingStarted?: () => void;
}

export interface RecordingResult {
  audio: Blob; // Final WAV used for both upload and playback
  durationMs: number;
}

export type AudioLevelCallback = (level: number) => void;
export type RecordingStateCallback = (state: RecordingState, error?: AudioRecorderError) => void;
export type RecordingTimeoutCallback = () => void;
