import { apiClient } from "@/lib/api-client";
import type { ApiResponse } from "@/types/auth";
import type {
  AIProviderStatus,
  ExtractedResumeProfile,
  ResumeAnalysis,
  ResumeDetail,
  ResumeSummary,
  UpdateExtractedProfilePayload,
} from "@/types/resume";

export const resumeService = {
  async listResumes(): Promise<ResumeSummary[]> {
    const { data } = await apiClient.get<ApiResponse<{ resumes: ResumeSummary[] }>>("/resumes/");
    return data.data?.resumes ?? [];
  },

  async uploadResume(
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<ResumeDetail> {
    const formData = new FormData();
    formData.append("file", file);

    const { data } = await apiClient.post<ApiResponse<ResumeDetail>>("/resumes/", formData, {
      onUploadProgress: (event) => {
        if (onProgress && event.total && event.total > 0) {
          const pct = Math.min(100, Math.round((event.loaded * 100) / event.total));
          onProgress(pct);
        }
      },
    });
    if (!data.data) {
      throw new Error(data.message || "Failed to upload resume.");
    }
    return data.data;
  },

  async getResume(resumeId: string): Promise<ResumeDetail> {
    const { data } = await apiClient.get<ApiResponse<ResumeDetail>>(`/resumes/${resumeId}/`);
    if (!data.data) {
      throw new Error(data.message || "Failed to load resume details.");
    }
    return data.data;
  },

  async getExtractedProfile(resumeId: string): Promise<ExtractedResumeProfile> {
    const { data } = await apiClient.get<ApiResponse<ExtractedResumeProfile>>(
      `/resumes/${resumeId}/profile/`
    );
    if (!data.data) {
      throw new Error(data.message || "Extracted profile unavailable.");
    }
    return data.data;
  },

  async updateExtractedProfile(
    resumeId: string,
    payload: UpdateExtractedProfilePayload
  ): Promise<ExtractedResumeProfile> {
    const { data } = await apiClient.patch<ApiResponse<ExtractedResumeProfile>>(
      `/resumes/${resumeId}/profile/`,
      payload
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to update extracted profile.");
    }
    return data.data;
  },

  async getResumeAnalysis(resumeId: string): Promise<ResumeAnalysis> {
    const { data } = await apiClient.get<ApiResponse<ResumeAnalysis>>(
      `/resumes/${resumeId}/analysis/`
    );
    if (!data.data) {
      throw new Error(data.message || "Resume analysis unavailable.");
    }
    return data.data;
  },

  async retryProcessing(resumeId: string, reextract = false): Promise<ResumeDetail> {
    const { data } = await apiClient.post<ApiResponse<ResumeDetail>>(
      `/resumes/${resumeId}/retry/`,
      { reextract }
    );
    if (!data.data) {
      throw new Error(data.message || "Failed to retry resume processing.");
    }
    return data.data;
  },

  async deleteResume(resumeId: string): Promise<void> {
    await apiClient.delete<ApiResponse<null>>(`/resumes/${resumeId}/`);
  },

  async getAIStatus(): Promise<AIProviderStatus> {
    const { data } = await apiClient.get<ApiResponse<AIProviderStatus>>("/resumes/ai-status/");
    if (!data.data) {
      throw new Error("Unable to fetch AI provider status.");
    }
    return data.data;
  },
};
