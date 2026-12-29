import { apiClient, resolveApiBaseUrl } from "@/lib/api-client";
import type { ApiResponse } from "@/types/auth";
import type {
  AdminAppealRecord,
  AdminReviewDetail,
  AdminReviewListItem,
  CandidateProctoringAppeal,
  FullscreenStatus,
  MonitorCapabilityStatus,
  ProctoringAssessmentType,
  ProctoringEvent,
  ProctoringEventIngestResponse,
  ProctoringEventInput,
  ProctoringEventReviewState,
  ProctoringPolicy,
  ProctoringReviewStatus,
  ProctoringSession,
  ProctoringSummaryPayload,
  SensorPermissionStatus,
} from "@/types/proctoring";

export function resolveProctoringWebSocketUrl(sessionId: string): string {
  const apiUrl = resolveApiBaseUrl();
  const parsed = new URL(apiUrl);
  const wsProto = parsed.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProto}//${parsed.host}/ws/proctoring/${sessionId}/`;
}

export const proctoringService = {
  async listPolicies(): Promise<{
    policies: ProctoringPolicy[];
    capabilities: Record<string, unknown>;
  }> {
    const { data } = await apiClient.get<
      ApiResponse<{ policies: ProctoringPolicy[]; capabilities: Record<string, unknown> }>
    >("/proctoring/policies/");
    return data.data ?? { policies: [], capabilities: {} };
  },

  async listMySessions(): Promise<ProctoringSession[]> {
    const { data } = await apiClient.get<ApiResponse<{ sessions: ProctoringSession[] }>>(
      "/proctoring/sessions/"
    );
    return data.data?.sessions ?? [];
  },

  async createOrGetSession(payload: {
    assessment_type: ProctoringAssessmentType;
    interview_session_id?: string | null;
    placement_round_id?: string | null;
    policy_code?: string;
    browser_capabilities?: Record<string, unknown>;
  }): Promise<ProctoringSession> {
    const { data } = await apiClient.post<ApiResponse<ProctoringSession>>(
      "/proctoring/sessions/",
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to initialize proctoring session.");
    return data.data;
  },

  async getSession(sessionId: string): Promise<ProctoringSession> {
    const { data } = await apiClient.get<ApiResponse<ProctoringSession>>(
      `/proctoring/sessions/${sessionId}/`
    );
    if (!data.data) throw new Error(data.message || "Proctoring session not found.");
    return data.data;
  },

  async submitConsent(sessionId: string, accepted: boolean): Promise<ProctoringSession> {
    const { data } = await apiClient.post<ApiResponse<ProctoringSession>>(
      `/proctoring/sessions/${sessionId}/consent/`,
      { accepted }
    );
    if (!data.data) throw new Error(data.message || "Unable to record consent.");
    return data.data;
  },

  async updatePreflight(
    sessionId: string,
    payload: {
      camera_permission?: SensorPermissionStatus;
      microphone_permission?: SensorPermissionStatus;
      fullscreen_status?: FullscreenStatus;
      vision_model_status?: MonitorCapabilityStatus;
      audio_monitor_status?: MonitorCapabilityStatus;
      browser_capabilities?: Record<string, unknown>;
      start_monitoring?: boolean;
    }
  ): Promise<ProctoringSession> {
    const { data } = await apiClient.post<ApiResponse<ProctoringSession>>(
      `/proctoring/sessions/${sessionId}/preflight/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to update pre-flight status.");
    return data.data;
  },

  async ingestEvents(
    sessionId: string,
    events: ProctoringEventInput[]
  ): Promise<ProctoringEventIngestResponse> {
    const { data } = await apiClient.post<ApiResponse<ProctoringEventIngestResponse>>(
      `/proctoring/sessions/${sessionId}/events/`,
      { events }
    );
    if (!data.data) throw new Error(data.message || "Unable to record proctoring events.");
    return data.data;
  },

  async listEvents(sessionId: string): Promise<ProctoringEvent[]> {
    const { data } = await apiClient.get<ApiResponse<{ events: ProctoringEvent[] }>>(
      `/proctoring/sessions/${sessionId}/events/`
    );
    return data.data?.events ?? [];
  },

  async completeSession(sessionId: string): Promise<ProctoringSession> {
    const { data } = await apiClient.post<ApiResponse<ProctoringSession>>(
      `/proctoring/sessions/${sessionId}/complete/`
    );
    if (!data.data) throw new Error(data.message || "Unable to complete proctoring session.");
    return data.data;
  },

  async getSummary(sessionId: string): Promise<ProctoringSummaryPayload> {
    const { data } = await apiClient.get<ApiResponse<ProctoringSummaryPayload>>(
      `/proctoring/sessions/${sessionId}/summary/`
    );
    if (!data.data) throw new Error(data.message || "Unable to load proctoring summary.");
    return data.data;
  },

  async submitAppeal(
    sessionId: string,
    payload: {
      reason_category:
        | "technical_issue"
        | "environment_noise"
        | "accessibility_need"
        | "false_positive"
        | "other";
      explanation: string;
      related_event_id?: string | null;
    }
  ): Promise<CandidateProctoringAppeal> {
    const { data } = await apiClient.post<ApiResponse<CandidateProctoringAppeal>>(
      `/proctoring/sessions/${sessionId}/appeals/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to submit appeal.");
    return data.data;
  },

  async purgeSessionTelemetry(sessionId: string): Promise<{ events_scrubbed: number }> {
    const { data } = await apiClient.delete<ApiResponse<{ events_scrubbed: number }>>(
      `/proctoring/sessions/${sessionId}/telemetry/`
    );
    return data.data ?? { events_scrubbed: 0 };
  },

  async listAdminReviews(statusFilter?: string): Promise<AdminReviewListItem[]> {
    const query = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    const { data } = await apiClient.get<ApiResponse<{ reviews: AdminReviewListItem[] }>>(
      `/proctoring/admin/reviews/${query}`
    );
    return data.data?.reviews ?? [];
  },

  async getAdminReviewDetail(reviewId: string): Promise<AdminReviewDetail> {
    const { data } = await apiClient.get<ApiResponse<AdminReviewDetail>>(
      `/proctoring/admin/reviews/${reviewId}/`
    );
    if (!data.data) throw new Error(data.message || "Review detail not found.");
    return data.data;
  },

  async resolveAdminReview(
    reviewId: string,
    payload: {
      status: ProctoringReviewStatus;
      candidate_summary_note?: string;
      private_admin_notes?: string;
      final_decision?: string;
      event_updates?: Array<{ event_id: string; review_state: ProctoringEventReviewState }>;
    }
  ): Promise<AdminReviewDetail> {
    const { data } = await apiClient.post<ApiResponse<AdminReviewDetail>>(
      `/proctoring/admin/reviews/${reviewId}/resolve/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to resolve proctoring review.");
    return data.data;
  },

  async resolveAdminAppeal(
    appealId: string,
    payload: {
      status: "submitted" | "under_review" | "accepted" | "rejected" | "needs_more_info";
      resolution_note?: string;
      private_admin_notes?: string;
    }
  ): Promise<AdminAppealRecord> {
    const { data } = await apiClient.post<ApiResponse<AdminAppealRecord>>(
      `/proctoring/admin/appeals/${appealId}/resolve/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to resolve appeal.");
    return data.data;
  },
};
