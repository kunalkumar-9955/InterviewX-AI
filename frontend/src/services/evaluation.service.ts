import { apiClient } from "@/lib/api-client";
import type { ApiResponse } from "@/types/auth";
import type {
  HistoricalPerformanceSummary,
  ImprovementPlan,
  InterviewEvaluationDetail,
  InterviewEvaluationStatus,
  InterviewEvaluationSummary,
  QuestionEvaluationItem,
} from "@/types/evaluation";

export const evaluationService = {
  async requestSessionEvaluation(
    sessionId: string,
    weights?: Record<string, number>
  ): Promise<InterviewEvaluationDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewEvaluationDetail>>(
      `/interviews/${sessionId}/evaluation/`,
      weights ? { weights } : {}
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to start interview evaluation.");
    }
    return data.data;
  },

  async getSessionEvaluation(sessionId: string): Promise<InterviewEvaluationDetail> {
    const { data } = await apiClient.get<ApiResponse<InterviewEvaluationDetail>>(
      `/interviews/${sessionId}/evaluation/`
    );
    if (!data.data) {
      throw new Error(data.message || "Evaluation report not found.");
    }
    return data.data;
  },

  async getSessionEvaluationStatus(sessionId: string): Promise<InterviewEvaluationStatus> {
    const { data } = await apiClient.get<ApiResponse<InterviewEvaluationStatus>>(
      `/interviews/${sessionId}/evaluation/status/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to check evaluation status.");
    }
    return data.data;
  },

  async getSessionQuestions(
    sessionId: string
  ): Promise<{ evaluation_id: string; status: string; questions: QuestionEvaluationItem[] }> {
    const { data } = await apiClient.get<
      ApiResponse<{ evaluation_id: string; status: string; questions: QuestionEvaluationItem[] }>
    >(`/interviews/${sessionId}/evaluation/questions/`);
    if (!data.data) {
      throw new Error(data.message || "Failed to retrieve question evaluations.");
    }
    return data.data;
  },

  async getSessionImprovementPlan(sessionId: string): Promise<ImprovementPlan> {
    const { data } = await apiClient.get<ApiResponse<ImprovementPlan>>(
      `/interviews/${sessionId}/improvement-plan/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to retrieve improvement plan.");
    }
    return data.data;
  },

  async listEvaluations(rubricVersion?: string): Promise<{
    evaluations: InterviewEvaluationSummary[];
    history_summary: HistoricalPerformanceSummary;
  }> {
    const { data } = await apiClient.get<
      ApiResponse<{
        evaluations: InterviewEvaluationSummary[];
        history_summary: HistoricalPerformanceSummary;
      }>
    >("/evaluations/", {
      params: rubricVersion ? { rubric_version: rubricVersion } : undefined,
    });
    return (
      data.data ?? {
        evaluations: [],
        history_summary: {
          total_completed_evaluations: 0,
          comparable_rubric_version: null,
          comparable_count: 0,
          trend_available: false,
          trend_note: "",
          latest_overall_score: null,
          score_delta: null,
          average_score: null,
          category_trends: [],
          repeated_weaknesses: [],
          recommended_future_focus: [],
          timeline: [],
        },
      }
    );
  },

  async getEvaluationDetail(evaluationId: string): Promise<InterviewEvaluationDetail> {
    const { data } = await apiClient.get<ApiResponse<InterviewEvaluationDetail>>(
      `/evaluations/${evaluationId}/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to retrieve evaluation detail.");
    }
    return data.data;
  },

  async retryEvaluation(evaluationId: string): Promise<InterviewEvaluationDetail> {
    const { data } = await apiClient.post<ApiResponse<InterviewEvaluationDetail>>(
      `/evaluations/${evaluationId}/retry/`
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to retry evaluation.");
    }
    return data.data;
  },
};
