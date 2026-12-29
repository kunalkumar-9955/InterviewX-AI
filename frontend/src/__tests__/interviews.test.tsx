import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import InterviewRoomPage from "@/app/interviews/[id]/page";
import InterviewResultsPage from "@/app/interviews/[id]/results/page";
import NewInterviewPage from "@/app/interviews/new/page";
import InterviewsPage from "@/app/interviews/page";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import { evaluationService } from "@/services/evaluation.service";
import { interviewService } from "@/services/interview.service";
import { resumeService } from "@/services/resume.service";
import type { User } from "@/types/auth";
import type { InterviewEvaluationDetail } from "@/types/evaluation";
import type { InterviewSessionDetail, InterviewSessionSummary } from "@/types/interview";

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  usePathname: () => "/interviews",
  useParams: () => ({ id: "session-1" }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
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

const sampleSummary: InterviewSessionSummary = {
  id: "session-1",
  interview_type: "technical",
  persona: "technical_interviewer",
  target_role: "Backend Engineer",
  experience_level: "entry",
  duration_minutes: 20,
  initial_difficulty: "medium",
  current_difficulty: "medium",
  status: "active",
  current_stage: "technical",
  question_count: 1,
  max_questions: 6,
  resume_id: "resume-1",
  resume_filename: "priya_resume.pdf",
  started_at: "2026-02-01T10:00:00Z",
  paused_at: null,
  ended_at: null,
  created_at: "2026-02-01T10:00:00Z",
  updated_at: "2026-02-01T10:00:00Z",
};

const activeDetail: InterviewSessionDetail = {
  ...sampleSummary,
  focus_topics: ["Django", "PostgreSQL"],
  current_question: "Explain how you optimize slow PostgreSQL queries in Django.",
  current_question_type: "technical",
  current_topic: "PostgreSQL",
  topics_covered: [],
  topics_remaining: ["Django"],
  follow_up_count: 0,
  is_processing_turn: false,
  last_error: "",
  has_pending_answer: false,
  turns: [
    {
      id: "turn-1",
      turn_number: 1,
      question_text: "Explain how you optimize slow PostgreSQL queries in Django.",
      question_type: "technical",
      topic: "PostgreSQL",
      difficulty: "medium",
      candidate_answer: "",
      answered_at: null,
      response_type: "",
      spoken_response: "",
      latency_ms: null,
      created_at: "2026-02-01T10:00:00Z",
    },
  ],
  evaluation_summary: null,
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

describe("Interview Setup, History & Room UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders interview history list", async () => {
    vi.spyOn(interviewService, "listSessions").mockResolvedValue([sampleSummary]);
    renderAuthenticated(<InterviewsPage />);

    expect(await screen.findByText("Backend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Technical Interviewer")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /enter interview room/i })).toBeInTheDocument();
  });

  it("supports resume selection, interview configuration, and starting a new interview", async () => {
    const user = userEvent.setup();
    vi.spyOn(resumeService, "listResumes").mockResolvedValue([
      {
        id: "resume-1",
        original_filename: "priya_resume.pdf",
        file_type: "pdf",
        mime_type: "application/pdf",
        file_size: 2048,
        processing_status: "completed",
        requires_ocr: false,
        page_count: 1,
        extraction_error: "",
        processed_at: "2026-02-01T10:00:00Z",
        analysis_status: "completed",
        has_extracted_profile: true,
        created_at: "2026-02-01T10:00:00Z",
        updated_at: "2026-02-01T10:00:00Z",
      },
    ]);
    const createSpy = vi.spyOn(interviewService, "createSession").mockResolvedValue(activeDetail);

    renderAuthenticated(<NewInterviewPage />);

    expect(await screen.findAllByText("priya_resume.pdf")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: /start interview/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith("/interviews/session-1");
    });
  });

  it("handles active distraction-free room, recovery error preservation, pause/resume, and end redirect to results", async () => {
    const user = userEvent.setup();
    vi.spyOn(interviewService, "getSession").mockResolvedValue(activeDetail);

    const nextDetail: InterviewSessionDetail = {
      ...activeDetail,
      question_count: 2,
      current_question: "How do you prevent N+1 queries with Django ORM?",
      turns: [
        {
          ...activeDetail.turns[0],
          candidate_answer: "I use EXPLAIN ANALYZE and add B-tree indexes.",
          response_type: "probe",
          spoken_response: "Good approach using EXPLAIN ANALYZE.",
        },
        {
          id: "turn-2",
          turn_number: 2,
          question_text: "How do you prevent N+1 queries with Django ORM?",
          question_type: "follow_up",
          topic: "Django",
          difficulty: "medium",
          candidate_answer: "",
          answered_at: null,
          response_type: "",
          spoken_response: "",
          latency_ms: null,
          created_at: "2026-02-01T10:01:00Z",
        },
      ],
    };

    const submitSpy = vi
      .spyOn(interviewService, "submitAnswer")
      .mockRejectedValueOnce(new Error("Temporary network error"))
      .mockResolvedValueOnce({
        session: nextDetail,
        latest_turn: nextDetail.turns[0],
        idempotent_replay: false,
      });

    const pauseSpy = vi
      .spyOn(interviewService, "pauseSession")
      .mockResolvedValue({ ...nextDetail, status: "paused" });
    const resumeSpy = vi
      .spyOn(interviewService, "resumeSession")
      .mockResolvedValue({ ...nextDetail, status: "active" });
    const completedDetail: InterviewSessionDetail = {
      ...nextDetail,
      status: "completed",
      evaluation_summary: {
        overall_summary: "Strong PostgreSQL indexing explanation.",
        strengths: ["Used EXPLAIN ANALYZE"],
        areas_for_improvement: ["Discuss composite indexes"],
        technical_depth_summary: "Solid query optimization foundation.",
        communication_summary: "Clear and concise.",
        recommended_next_topics: ["Query plans"],
        evidence_highlights: ["Mentioned B-tree indexes"],
      },
    };
    const endSpy = vi.spyOn(interviewService, "endSession").mockResolvedValue(completedDetail);

    const { unmount } = renderAuthenticated(<InterviewRoomPage />);

    expect(
      await screen.findByText("Explain how you optimize slow PostgreSQL queries in Django.")
    ).toBeInTheDocument();
    // Distraction-free room hides global navbar & Conversation History
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByText(/conversation history/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/overall summary/i)).not.toBeInTheDocument();

    // Unmute Mic in headless jsdom lacking MediaDevices triggers recovery fallback cleanly
    await user.click(screen.getByRole("button", { name: /unmute mic/i }));

    const textarea = await screen.findByLabelText(/recovery interview answer/i);
    await user.type(textarea, "I use EXPLAIN ANALYZE and add B-tree indexes.");
    await user.click(screen.getByRole("button", { name: /submit recovery answer/i }));

    // Answer text is preserved on error
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(textarea).toHaveValue("I use EXPLAIN ANALYZE and add B-tree indexes.");

    // Retry submit succeeds
    await user.click(screen.getByRole("button", { name: /submit recovery answer/i }));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
    });
    expect(
      await screen.findByText("How do you prevent N+1 queries with Django ORM?")
    ).toBeInTheDocument();

    // Pause & Resume
    await user.click(screen.getByRole("button", { name: /^pause$/i }));
    await waitFor(() => expect(pauseSpy).toHaveBeenCalledWith("session-1"));
    await user.click(screen.getByRole("button", { name: /^resume$/i }));
    await waitFor(() => expect(resumeSpy).toHaveBeenCalledWith("session-1"));

    // End Interview redirects to dedicated /results route
    await user.click(screen.getByRole("button", { name: /end interview/i }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /confirm end interview/i }));

    await waitFor(() => expect(endSpy).toHaveBeenCalledWith("session-1"));
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/interviews/session-1/results")
    );
    unmount();

    // Dedicated Results page renders global navigation, Completed Summary, and Conversation History
    const mockEval: InterviewEvaluationDetail = {
      id: "eval-1",
      interview_session_id: "session-1",
      target_role: "Backend Engineer",
      interview_type: "technical",
      persona: "technical_interviewer",
      experience_level: "entry",
      interview_date: "2026-02-01T10:10:00Z",
      status: "completed",
      overall_score: 84.5,
      rubric_version: "v1-technical",
      score_label: "AI-Generated Estimate",
      confidence: 0.88,
      total_questions: 2,
      answered_questions: 1,
      evaluator_provider: "ollama",
      evaluator_model: "qwen3:4b",
      completed_at: "2026-02-01T10:11:00Z",
      created_at: "2026-02-01T10:10:30Z",
      updated_at: "2026-02-01T10:11:00Z",
      schema_version: "1.0",
      error_message: "",
      attempt_count: 1,
      processing_started_at: "2026-02-01T10:10:31Z",
      scoring_rubric: {
        rubric_version: "v1-technical",
        interview_type: "technical",
        description: "Technical rubric",
        weights: {
          technical_accuracy: 30,
          conceptual_understanding: 20,
          problem_solving: 20,
          practical_knowledge: 15,
          communication: 10,
          answer_relevance: 5,
        },
      },
      category_scores: {
        technical_accuracy: {
          label: "Technical Accuracy",
          score: 86,
          weight: 30,
          applicable: true,
          evaluated_turns: 1,
          rationale: "Accurate indexing concepts.",
        },
      },
      strengths: [
        {
          title: "Query Profiling",
          detail: "Used EXPLAIN ANALYZE accurately.",
          turn_number: 1,
          evidence: "I use EXPLAIN ANALYZE and add B-tree indexes.",
        },
      ],
      improvement_areas: [
        {
          title: "Composite Indexes",
          detail: "Did not mention column selectivity order.",
          why_it_matters: "Prevents suboptimal index scans.",
          turn_number: 1,
          evidence: "",
        },
      ],
      next_interview_recommendations: ["Practice composite index design for multi-column queries."],
      executive_summary: "Strong PostgreSQL indexing explanation.",
      question_evaluations: [],
      improvement_plan: {
        id: "plan-1",
        items: [],
        recommended_focus: ["Composite Indexes"],
        estimated_total_minutes: 30,
        created_at: "2026-02-01T10:11:00Z",
        updated_at: "2026-02-01T10:11:00Z",
      },
    };
    vi.spyOn(interviewService, "getSession").mockResolvedValue(completedDetail);
    vi.spyOn(evaluationService, "getSessionEvaluationStatus").mockResolvedValue({
      id: "eval-1",
      interview_session_id: "session-1",
      status: "completed",
      attempt_count: 1,
      total_questions: 2,
      answered_questions: 1,
      evaluator_provider: "ollama",
      evaluator_model: "qwen3:4b",
      error_message: "",
      processing_started_at: "2026-02-01T10:10:31Z",
      completed_at: "2026-02-01T10:11:00Z",
    });
    vi.spyOn(evaluationService, "getSessionEvaluation").mockResolvedValue(mockEval);
    renderAuthenticated(<InterviewResultsPage />);
    expect(await screen.findByText("Completed Interview Summary")).toBeInTheDocument();
    expect(screen.getByText("Conversation History")).toBeInTheDocument();
    expect(screen.getByText("Strong PostgreSQL indexing explanation.")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /primary navigation/i })).toBeInTheDocument();
  });
});
