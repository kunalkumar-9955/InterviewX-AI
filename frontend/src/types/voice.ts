export type VoiceState =
  | "idle"
  | "checking_permissions"
  | "connecting"
  | "ready"
  | "ai_thinking"
  | "preparing_audio"
  | "ai_speaking"
  | "candidate_listening"
  | "speech_detected"
  | "processing_answer"
  | "candidate_reviewing"
  | "submitting_answer"
  | "answer_submitted"
  | "reconnecting"
  | "paused"
  | "completed"
  | "recognition_error"
  | "error";

export type STTProviderName = "local_whisper" | "local_vosk" | "browser_web_speech" | "disabled";
export type TTSProviderName = "edge_tts" | "local_sapi" | "disabled";
export type DevicePermissionState = "unknown" | "checking" | "granted" | "denied" | "unsupported";

export interface AudioInputDeviceInfo {
  deviceId: string;
  label: string;
}

export interface TTSWordBoundary {
  text: string;
  offset_ms: number;
  duration_ms: number;
}

export interface TranscriptSegmentItem {
  id: string;
  interview_session: string;
  interview_turn_id: string | null;
  speaker: "ai" | "candidate";
  text: string;
  timestamp: string;
  segment_type: "question" | "response" | "answer" | "acknowledgement" | "closing";
  is_final: boolean;
  sequence_number: number;
  created_at: string;
}

export interface VoiceHealthStatus {
  stt: {
    provider: STTProviderName;
    available: boolean;
    message: string;
    providers: Record<
      string,
      { available: boolean; message: string; is_external?: boolean }
    >;
  };
  tts: {
    provider: TTSProviderName;
    fallback_provider: TTSProviderName;
    available: boolean;
    message: string;
    providers: Record<
      string,
      { available: boolean; message: string; is_external: boolean }
    >;
  };
}

export interface TTSSynthesisPayload {
  audio_base64: string;
  mime_type: string;
  provider: string;
  voice: string;
  latency_ms: number;
  word_boundaries: TTSWordBoundary[];
}
