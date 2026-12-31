import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ResumeDetailPage from "@/app/resumes/[id]/page";
import ResumesPage from "@/app/resumes/page";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import { resumeService } from "@/services/resume.service";
import type { User } from "@/types/auth";
import type { ResumeDetail, ResumeSummary } from "@/types/resume";

const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: mockReplace,
  }),
  usePathname: () => "/resumes",
  useParams: () => ({ id: "resume-1" }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

const sampleUser: User = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Priya Sharma",
  email: "priya@example.com",
  is_active: true,
  date_joined: "2026-01-10T10:00:00Z",
  last_login: "2026-01-15T10:00:00Z",
  created_at: "2026-01-10T10:00:00Z",
  updated_at: "2026-01-15T10:00:00Z",
  profile: {
    id: "22222222-2222-2222-2222-222222222222",
    profile_image: null,
    phone_number: "",
    education: "",
    current_role: "",
    bio: "",
    created_at: "2026-01-10T10:00:00Z",
    updated_at: "2026-01-15T10:00:00Z",
  },
};

const sampleResumeSummary: ResumeSummary = {
  id: "resume-1",
  original_filename: "priya_resume.pdf",
  file_type: "pdf",
  mime_type: "application/pdf",
  file_size: 42000,
  processing_status: "completed",
  requires_ocr: false,
  page_count: 1,
  extraction_error: "",
  processed_at: "2026-02-01T10:00:00Z",
  analysis_status: "unavailable",
  has_extracted_profile: true,
  created_at: "2026-02-01T10:00:00Z",
  updated_at: "2026-02-01T10:00:00Z",
};

const sampleResumeDetail: ResumeDetail = {
  ...sampleResumeSummary,
  raw_extracted_text: "Priya Sharma\npriya@example.com\nSkills\nPython, Django",
  extracted_profile: {
    id: "ep-1",
    resume_id: "resume-1",
    personal_info: {
      full_name: "Priya Sharma",
      email: "priya@example.com",
      phone: null,
      location: "Bengaluru, India",
    },
    education: [
      {
        institution: "National Tech University",
        degree: "B.Tech",
        field_of_study: "Computer Science",
        start_year: "2019",
        end_year: "2023",
        grade: "8.9 CGPA",
      },
    ],
    skills: {
      programming_languages: ["Python"],
      frameworks: ["Django"],
      databases: ["PostgreSQL"],
      tools: ["Git"],
      technical_skills: [],
      soft_skills: [],
    },
    experience: [],
    projects: [],
    certifications: [],
    additional_sections: {
      internships: [],
      achievements: [],
      publications: [],
      extracurricular_activities: [],
    },
    is_user_edited: false,
    created_at: "2026-02-01T10:00:00Z",
    updated_at: "2026-02-01T10:00:00Z",
  },
  analysis: {
    id: "ra-1",
    resume_id: "resume-1",
    status: "unavailable",
    provider_name: "ollama",
    model_name: "llama3.2",
    summary: "",
    technical_skill_analysis: "",
    strengths: [],
    missing_or_unclear_info: [],
    project_presentation_quality: "",
    experience_relevance: "",
    education_summary: "",
    improvement_suggestions: [],
    recommended_technical_topics: [],
    potential_interview_areas: [],
    error_message: "Ollama is not running.",
    analyzed_at: null,
    created_at: "2026-02-01T10:00:00Z",
    updated_at: "2026-02-01T10:00:00Z",
  },
};

function renderAuthenticated(ui: React.ReactElement) {
  const value: AuthContextValue = {
    user: sampleUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
    setUser: vi.fn(),
  };
  return render(<AuthContext.Provider value={value}>{ui}</AuthContext.Provider>);
}

describe("Resume Management & Detail UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders resume list, validates unsupported file upload, and confirms deletion", async () => {
    const user = userEvent.setup({ applyAccept: false });
    vi.spyOn(resumeService, "listResumes").mockResolvedValue([sampleResumeSummary]);
    vi.spyOn(resumeService, "getAIStatus").mockResolvedValue({
      provider_name: "ollama",
      model_name: "llama3.2",
      available: false,
      message: "Ollama is not running.",
    });
    const deleteSpy = vi.spyOn(resumeService, "deleteResume").mockResolvedValue(undefined);

    renderAuthenticated(<ResumesPage />);

    expect(await screen.findByText("priya_resume.pdf")).toBeInTheDocument();
    expect(screen.getByText("Extracted")).toBeInTheDocument();
    expect(screen.getByText("AI Unavailable")).toBeInTheDocument();

    // Wait for empty state or list -> test empty state separately below
    // Unsupported file validation
    const fileInput = screen.getByLabelText(/select resume file/i) as HTMLInputElement;
    const badFile = new File(["plain text"], "notes.txt", { type: "text/plain" });
    await user.upload(fileInput, badFile);
    expect(await screen.findByRole("alert")).toHaveTextContent(/unsupported file format/i);

    // Valid upload shows inline success banner
    const uploadSpy = vi.spyOn(resumeService, "uploadResume").mockResolvedValue({
      ...sampleResumeDetail,
      id: "resume-2",
      original_filename: "valid_resume.pdf",
    });
    const okFile = new File(["%PDF-1.4"], "valid_resume.pdf", { type: "application/pdf" });
    await user.upload(fileInput, okFile);
    expect(screen.getByText("valid_resume.pdf")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /upload & extract resume/i }));
    await waitFor(() => expect(uploadSpy).toHaveBeenCalled());
    expect(
      await screen.findByText(/valid_resume\.pdf uploaded and processed/i)
    ).toBeInTheDocument();

    // Delete confirmation
    await user.click(screen.getByRole("button", { name: /delete priya_resume\.pdf/i }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith("resume-1");
    });
  });

  it("renders empty resume state cleanly when user has no resumes", async () => {
    vi.spyOn(resumeService, "listResumes").mockResolvedValue([]);
    vi.spyOn(resumeService, "getAIStatus").mockResolvedValue({
      provider_name: "ollama",
      model_name: "qwen3:4b",
      available: true,
      message: "Ready",
    });

    renderAuthenticated(<ResumesPage />);
    expect(await screen.findByText(/no resumes uploaded yet/i)).toBeInTheDocument();
  });

  it("displays API load errors gracefully on resumes page", async () => {
    vi.spyOn(resumeService, "listResumes").mockRejectedValue({
      isAxiosError: true,
      response: {
        data: { success: false, message: "Database temporarily unavailable.", errors: {} },
      },
    });
    vi.spyOn(resumeService, "getAIStatus").mockRejectedValue(new Error("fail"));

    renderAuthenticated(<ResumesPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/database temporarily unavailable/i);
  });

  it("renders resume detail, allows editing extracted profile, and displays unavailable AI notice", async () => {
    const user = userEvent.setup();
    vi.spyOn(resumeService, "getResume").mockResolvedValue(sampleResumeDetail);
    const updateSpy = vi.spyOn(resumeService, "updateExtractedProfile").mockResolvedValue({
      ...sampleResumeDetail.extracted_profile!,
      personal_info: {
        ...sampleResumeDetail.extracted_profile!.personal_info,
        location: "Hyderabad, India",
      },
      is_user_edited: true,
    });

    renderAuthenticated(<ResumeDetailPage />);

    expect(await screen.findByRole("heading", { name: "priya_resume.pdf" })).toBeInTheDocument();
    expect(screen.getByText("Bengaluru, India")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /edit extracted profile/i }));
    const locInput = screen.getByLabelText(/location/i);
    await user.clear(locInput);
    await user.type(locInput, "Hyderabad, India");
    await user.click(screen.getByRole("button", { name: /save extracted profile/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/extracted profile changes saved/i)).toBeInTheDocument();

    // Switch to AI Analysis tab and confirm honest unavailable notice
    await user.click(screen.getByRole("tab", { name: /ai analysis/i }));
    expect(await screen.findByText(/ai provider is currently unavailable/i)).toBeInTheDocument();
  });
});
