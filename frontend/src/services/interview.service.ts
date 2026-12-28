import { apiClient } from "@/lib/api-client";
import type { ApiResponse } from "@/types/auth";
import type {
  CreateInterviewPayload,
  InterviewSessionDetail,
  InterviewSessionSummary,
  SubmitAnswerResponse,
} from "@/types/interview";

export const interviewService = {
  async listSessions(): Promise<InterviewSessionSummary[]> {
    const { data } = await apiClient.get<
      ApiResponse<{ sessions: InterviewSessionSummary[] }>
    >("/interviews/");
    return data.data?.sessions ?? [];
  },

  async createSession(payload: CreateInterviewPayload): Promise<InterviewSessionDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewSessionDetail>>(
      "/interviews/",
      payload
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to create interview session.");
    }
    return data.data;
  },

  async getSession(sessionId: string): Promise<InterviewSessionDetail> {
    const { data } = await apiClient.get<ApiResponse<InterviewSessionDetail>>(
      `/interviews/${sessionId}/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to load interview session.");
    }
    return data.data;
  },

  async startSession(sessionId: string): Promise<InterviewSessionDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewSessionDetail>>(
      `/interviews/${sessionId}/start/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to start interview.");
    }
    return data.data;
  },

  async submitAnswer(
    sessionId: string,
    answer: string,
    submissionId: string
  ): Promise<SubmitAnswerResponse> {
    const { data } = await apiClient.post<ApiResponse<SubmitAnswerResponse>>(
      `/interviews/${sessionId}/answer/`,
      { answer, submission_id: submissionId }
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to process answer.");
    }
    return data.data;
  },

  async retryPendingTurn(sessionId: string): Promise<SubmitAnswerResponse> {
    const { data } = await apiClient.post<ApiResponse<SubmitAnswerResponse>>(
      `/interviews/${sessionId}/retry-turn/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to retry interview turn.");
    }
    return data.data;
  },

  async pauseSession(sessionId: string): Promise<InterviewSessionDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewSessionDetail>>(
      `/interviews/${sessionId}/pause/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to pause interview.");
    }
    return data.data;
  },

  async resumeSession(sessionId: string): Promise<InterviewSessionDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewSessionDetail>>(
      `/interviews/${sessionId}/resume/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to resume interview.");
    }
    return data.data;
  },

  async endSession(sessionId: string): Promise<InterviewSessionDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewSessionDetail>>(
      `/interviews/${sessionId}/end/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to end interview.");
    }
    return data.data;
  },

  async cancelSession(sessionId: string): Promise<InterviewSessionDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewSessionDetail>>(
      `/interviews/${sessionId}/cancel/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to cancel interview.");
    }
    return data.data;
  },
};
