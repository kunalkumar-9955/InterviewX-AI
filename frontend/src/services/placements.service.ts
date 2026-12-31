import { apiClient } from "@/lib/api-client";
import type { ApiResponse } from "@/types/auth";
import type {
  CodingSampleRunResult,
  CodingStaticReviewResult,
  CodingSubmissionItem,
  CompanyDetail,
  CompanyRole,
  CompanySummary,
  EligibilityCheckResult,
  EligibilityInput,
  PlacementDriveDetail,
  PlacementDriveSummary,
  PlacementFinalReport,
  PlacementHistorySummary,
  PlacementRound,
  RoundQuestionsPayload,
  RoundResultPayload,
  ScheduleMode,
} from "@/types/placements";

export const placementsService = {
  async listCompanies(params?: {
    search?: string;
    category?: string;
    role?: string;
  }): Promise<CompanySummary[]> {
    const { data } = await apiClient.get<ApiResponse<{ companies: CompanySummary[] }>>(
      "/placements/companies/",
      { params }
    );
    return data.data?.companies ?? [];
  },

  async getCompanyDetail(companyId: string): Promise<CompanyDetail> {
    const { data } = await apiClient.get<ApiResponse<CompanyDetail>>(
      `/placements/companies/${companyId}/`
    );
    if (!data.data) throw new Error(data.message || "Company not found.");
    return data.data;
  },

  async listCompanyRoles(companyId: string): Promise<CompanyRole[]> {
    const { data } = await apiClient.get<ApiResponse<{ roles: CompanyRole[] }>>(
      `/placements/companies/${companyId}/roles/`
    );
    return data.data?.roles ?? [];
  },

  async checkEligibility(payload: {
    company_id: string;
    role_id: string;
    template_id?: string | null;
    resume_id?: string | null;
    candidate_eligibility_input?: EligibilityInput;
    practice_override?: boolean;
  }): Promise<EligibilityCheckResult> {
    const { data } = await apiClient.post<ApiResponse<EligibilityCheckResult>>(
      "/placements/eligibility-check/",
      payload
    );
    if (!data.data) throw new Error(data.message || "Eligibility check failed.");
    return data.data;
  },

  async listDrives(): Promise<PlacementDriveSummary[]> {
    const { data } = await apiClient.get<ApiResponse<{ drives: PlacementDriveSummary[] }>>(
      "/placements/drives/"
    );
    return data.data?.drives ?? [];
  },

  async createDrive(payload: {
    company_id: string;
    role_id: string;
    template_id?: string | null;
    resume_id?: string | null;
    schedule_mode: ScheduleMode;
    candidate_eligibility_input?: EligibilityInput;
    practice_override?: boolean;
    allow_duplicate_active?: boolean;
    user_timezone?: string;
  }): Promise<PlacementDriveDetail> {
    const { data } = await apiClient.post<ApiResponse<PlacementDriveDetail>>(
      "/placements/drives/",
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to create placement drive.");
    return data.data;
  },

  async getDriveOverview(driveId: string): Promise<{
    drive: PlacementDriveDetail;
    rounds: PlacementRound[];
    disclaimer: string;
  }> {
    const { data } = await apiClient.get<
      ApiResponse<{
        drive: PlacementDriveDetail;
        rounds: PlacementRound[];
        disclaimer: string;
      }>
    >(`/placements/drives/${driveId}/overview/`);
    if (!data.data) throw new Error(data.message || "Drive overview not found.");
    return data.data;
  },

  async startDrive(driveId: string): Promise<PlacementDriveDetail> {
    const { data } = await apiClient.post<ApiResponse<PlacementDriveDetail>>(
      `/placements/drives/${driveId}/start/`
    );
    if (!data.data) throw new Error(data.message || "Unable to start placement drive.");
    return data.data;
  },

  async cancelDrive(driveId: string): Promise<PlacementDriveDetail> {
    const { data } = await apiClient.post<ApiResponse<PlacementDriveDetail>>(
      `/placements/drives/${driveId}/cancel/`
    );
    if (!data.data) throw new Error(data.message || "Unable to withdraw placement drive.");
    return data.data;
  },

  async advanceSimulationClock(
    driveId: string,
    payload: { hours?: number; minutes?: number }
  ): Promise<PlacementDriveDetail> {
    const { data } = await apiClient.post<ApiResponse<PlacementDriveDetail>>(
      `/placements/drives/${driveId}/advance-clock/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to advance simulation clock.");
    return data.data;
  },

  async startRound(driveId: string, roundId: string): Promise<PlacementRound> {
    const { data } = await apiClient.post<ApiResponse<PlacementRound>>(
      `/placements/drives/${driveId}/rounds/${roundId}/start/`
    );
    if (!data.data) throw new Error(data.message || "Unable to start round.");
    return data.data;
  },

  async getRoundQuestions(driveId: string, roundId: string): Promise<RoundQuestionsPayload> {
    const { data } = await apiClient.get<ApiResponse<RoundQuestionsPayload>>(
      `/placements/drives/${driveId}/rounds/${roundId}/questions/`
    );
    if (!data.data) throw new Error(data.message || "Unable to load round questions.");
    return data.data;
  },

  async saveRoundAnswers(
    driveId: string,
    roundId: string,
    answers: Array<{
      question_id: string;
      selected_answer?: Record<string, unknown>;
      is_marked_for_review?: boolean;
    }>
  ): Promise<{ attempt_id: string; status: string; auto_expired: boolean }> {
    const { data } = await apiClient.post<
      ApiResponse<{ attempt_id: string; status: string; auto_expired: boolean }>
    >(`/placements/drives/${driveId}/rounds/${roundId}/answers/`, { answers });
    if (!data.data) throw new Error(data.message || "Failed to save answers.");
    return data.data;
  },

  async runCodingSampleTests(
    driveId: string,
    roundId: string,
    payload: {
      question_id: string;
      language: string;
      source_code: string;
      custom_input?: string | null;
    }
  ): Promise<CodingSampleRunResult> {
    const { data } = await apiClient.post<ApiResponse<CodingSampleRunResult>>(
      `/placements/drives/${driveId}/rounds/${roundId}/coding-run/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to run code.");
    return data.data;
  },

  async reviewCodingStatic(
    driveId: string,
    roundId: string,
    payload: { question_id: string; language: string; source_code: string }
  ): Promise<CodingStaticReviewResult> {
    const { data } = await apiClient.post<ApiResponse<CodingStaticReviewResult>>(
      `/placements/drives/${driveId}/rounds/${roundId}/coding-review/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Unable to run static code review.");
    return data.data;
  },

  async submitCodingSolution(
    driveId: string,
    roundId: string,
    payload: { question_id: string; language: string; source_code: string }
  ): Promise<CodingSubmissionItem> {
    const { data } = await apiClient.post<ApiResponse<CodingSubmissionItem>>(
      `/placements/drives/${driveId}/rounds/${roundId}/coding-submit/`,
      payload
    );
    if (!data.data) throw new Error(data.message || "Failed to record code submission.");
    return data.data;
  },

  async submitRound(
    driveId: string,
    roundId: string,
    submissionId?: string
  ): Promise<{
    idempotent_replay: boolean;
    round: PlacementRound;
    drive: PlacementDriveDetail;
    result: RoundResultPayload;
  }> {
    const { data } = await apiClient.post<
      ApiResponse<{
        idempotent_replay: boolean;
        round: PlacementRound;
        drive: PlacementDriveDetail;
        result: RoundResultPayload;
      }>
    >(`/placements/drives/${driveId}/rounds/${roundId}/submit/`, {
      submission_id: submissionId || "",
    });
    if (!data.data) throw new Error(data.message || "Failed to submit round.");
    return data.data;
  },

  async getRoundResult(driveId: string, roundId: string): Promise<RoundResultPayload> {
    const { data } = await apiClient.get<ApiResponse<RoundResultPayload>>(
      `/placements/drives/${driveId}/rounds/${roundId}/result/`
    );
    if (!data.data) throw new Error(data.message || "Round result unavailable.");
    return data.data;
  },

  async getDriveResults(driveId: string): Promise<{
    drive: PlacementDriveDetail;
    final_report: PlacementFinalReport;
    round_results: RoundResultPayload[];
  }> {
    const { data } = await apiClient.get<
      ApiResponse<{
        drive: PlacementDriveDetail;
        final_report: PlacementFinalReport;
        round_results: RoundResultPayload[];
      }>
    >(`/placements/drives/${driveId}/results/`);
    if (!data.data) throw new Error(data.message || "Unable to retrieve placement report.");
    return data.data;
  },

  async getHistory(): Promise<{
    drives: PlacementDriveSummary[];
    summary: PlacementHistorySummary;
  }> {
    const { data } = await apiClient.get<
      ApiResponse<{
        drives: PlacementDriveSummary[];
        summary: PlacementHistorySummary;
      }>
    >("/placements/history/");
    return (
      data.data ?? {
        drives: [],
        summary: {
          total_drives: 0,
          completed_drives: 0,
          simulated_selections: 0,
          average_overall_percentage: null,
        },
      }
    );
  },
};
