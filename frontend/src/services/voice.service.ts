import { apiClient, resolveApiBaseUrl } from "@/lib/api-client";
import type { ApiResponse } from "@/types/auth";
import type {
  TranscriptSegmentItem,
  TTSSynthesisPayload,
  VoiceHealthStatus,
} from "@/types/voice";

export function resolveVoiceWebSocketUrl(sessionId: string): string {
  const apiBase = resolveApiBaseUrl();
  const parsed = new URL(apiBase);
  const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${parsed.host}/ws/interviews/${sessionId}/`;
}

export const voiceService = {
  async getHealth(): Promise<VoiceHealthStatus> {
    const { data } = await apiClient.get<ApiResponse<VoiceHealthStatus>>("/voice/health/");
    if (!data.data) {
      throw new Error(data.message || "Failed to load voice provider status.");
    }
    return data.data;
  },

  async synthesizeSpeech(
    sessionId: string,
    text: string,
    provider?: "edge_tts" | "local_sapi"
  ): Promise<TTSSynthesisPayload> {
    const { data } = await apiClient.post<ApiResponse<TTSSynthesisPayload>>("/voice/tts/", {
      session_id: sessionId,
      text,
      ...(provider ? { provider } : {}),
    });
    if (!data.data) {
      throw new Error(data.message || "Speech synthesis failed.");
    }
    return data.data;
  },

  async getSessionTranscripts(sessionId: string): Promise<TranscriptSegmentItem[]> {
    const { data } = await apiClient.get<
      ApiResponse<{ transcript_segments: TranscriptSegmentItem[] }>
    >(`/voice/sessions/${sessionId}/transcripts/`);
    return data.data?.transcript_segments ?? [];
  },
};
