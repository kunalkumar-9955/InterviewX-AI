import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import InterviewResultsPage from "@/app/interviews/[id]/results/page";
import { PerformanceHistoryPanel } from "@/components/evaluations/performance-history-panel";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import { evaluationService } from "@/services/evaluation.service";
import { interviewService } from "@/services/interview.service";
import { voiceService } from "@/services/voice.service";
import type { User } from "@/types/auth";
import type {
  HistoricalPerformanceSummary,
  InterviewEvaluationDetail,
  InterviewEvaluationSummary,
} from "@/types/evaluation";
import type { InterviewSessionDetail } from "@/types/interview";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/interviews/session-1/results",
  useParams: () => ({ id: "session-1" }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const sampleUser: User = {
  id: "u-1",
  full_name: "Maya Lin",
  email: "maya@example.com",
  is_active: true,
  date_joined: "2026-01-01T00:00:00Z",
  last_login: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  profile: {
    id: "p-1",
    profile_image: null,
    phone_number: "",
    education: "",
    current_role: "Backend Engineer",
    bio: "",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
};

const completedSession: InterviewSessionDetail = {
  id: "session-1",
  interview_type: "technical",
  persona: "technical_interviewer",
  target_role: "Backend Engineer",
  experience_level: "mid",
  duration_minutes: 20,
  initial_difficulty: "medium",
  current_difficulty: "medium",
  status: "completed",
  current_stage: "closing",
  question_count: 1,
  max_questions: 4,
  resume_id: null,
  resume_filename: null,
  started_at: "2026-02-01T10:00:00Z",
  paused_at: null,
  ended_at: "2026-02-01T10:15:00Z",
  created_at: "2026-02-01T10:00:00Z",
  updated_at: "2026-02-01T10:15:00Z",
  focus_topics: ["PostgreSQL"],
  current_question: "",
  current_question_type: "",
  current_topic: "PostgreSQL",
  topics_covered: ["PostgreSQL"],
  topics_remaining: [],
  follow_up_count: 0,
  is_processing_turn: false,
  last_error: "",
  has_pending_answer: false,
  turns: [
    {
      id: "turn-1",
      turn_number: 1,
      question_text: "How did you prevent race conditions in PostgreSQL?",
      question_type: "technical",
      topic: "PostgreSQL",
      difficulty: "medium",
      candidate_answer: "I used transaction.atomic with select_for_update and idempotency keys.",
      answered_at: "2026-02-01T10:05:00Z",
      response_type: "probe",
      spoken_response: "Good explanation.",
      latency_ms: 850,
      created_at: "2026-02-01T10:00:00Z",
    },
  ],
  evaluation_summary: null,
};

const fullReport: InterviewEvaluationDetail = {
  id: "eval-1",
  interview_session_id: "session-1",
  target_role: "Backend Engineer",
  interview_type: "technical",
  persona: "technical_interviewer",
  experience_level: "mid",
  interview_date: "2026-02-01T10:15:00Z",
  status: "completed",
  overall_score: 86.0,
  rubric_version: "v1-technical",
  score_label: "AI-Generated Estimate",
  confidence: 0.91,
  total_questions: 1,
  answered_questions: 1,
  evaluator_provider: "ollama",
  evaluator_model: "qwen3:4b",
  completed_at: "2026-02-01T10:16:00Z",
  created_at: "2026-02-01T10:15:05Z",
  updated_at: "2026-02-01T10:16:00Z",
  schema_version: "1.0",
  error_message: "",
  attempt_count: 1,
  processing_started_at: "2026-02-01T10:15:06Z",
  scoring_rubric: {
    rubric_version: "v1-technical",
    interview_type: "technical",
    description: "Weighted technical rubric.",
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
      score: 88,
      weight: 30,
      applicable: true,
      evaluated_turns: 1,
      rationale: "Correct locking usage.",
    },
    communication: {
      label: "Communication",
      score: null,
      weight: 10,
      applicable: false,
      evaluated_turns: 0,
      rationale: "Not evaluated.",
    },
  },
  strengths: [
    {
      title: "Row Locking Precision",
      detail: "Applied select_for_update cleanly inside transactions.",
      turn_number: 1,
      evidence: "select_for_update and idempotency keys",
    },
  ],
  improvement_areas: [
    {
      title: "Isolation Trade-offs",
      detail: "Did not mention Read Committed vs Repeatable Read.",
      why_it_matters: "Isolation level impacts throughput under contention.",
      turn_number: 1,
      evidence: "",
    },
  ],
  next_interview_recommendations: ["Discuss deadlock handling and retry backoff in PostgreSQL."],
  executive_summary: "Strong practical grasp of atomic transactions.",
  question_evaluations: [
    {
      id: "qe-1",
      turn_number: 1,
      interview_turn_id: "turn-1",
      question_text: "How did you prevent race conditions in PostgreSQL?",
      question_type: "technical",
      topic: "PostgreSQL",
      difficulty: "medium",
      candidate_answer: "I used transaction.atomic with select_for_update and idempotency keys.",
      answer_status: "answered",
      overall_question_score: 86.0,
      scores: {
        technical_accuracy: {
          score: 88,
          applicable: true,
          reason: "Correctly referenced atomic and select_for_update.",
        },
      },
      strengths: ["Named concrete Django/PostgreSQL locking primitives."],
      weaknesses: ["Missed isolation level discussion."],
      factual_errors: [],
      missing_concepts: ["Serializable isolation"],
      suggested_answer:
        "Wrap critical updates in transaction.atomic() with select_for_update() and handle serialization retries.",
      recommended_topics: ["PostgreSQL MVCC"],
      evidence: ["I used transaction.atomic with select_for_update and idempotency keys."],
      confidence: 0.91,
      is_uncertain: false,
      uncertainty_reason: "",
      created_at: "2026-02-01T10:16:00Z",
    },
  ],
  improvement_plan: {
    id: "plan-1",
    recommended_focus: ["PostgreSQL MVCC"],
    estimated_total_minutes: 45,
    created_at: "2026-02-01T10:16:00Z",
    updated_at: "2026-02-01T10:16:00Z",
    items: [
      {
        topic: "PostgreSQL MVCC",
        reason: "Clarify isolation behavior under concurrent load.",
        related_question: "How did you prevent race conditions in PostgreSQL?",
        turn_number: 1,
        observed_weakness: "Omitted isolation level comparison.",
        learning_objectives: ["Compare Read Committed and Repeatable Read"],
        study_activity: "Read PostgreSQL Concurrency docs.",
        practice_exercise: "Run concurrent update tests with two DB sessions.",
        priority: "high",
        estimated_minutes: 45,
        success_criteria: "Explain deadlock recovery clearly.",
      },
    ],
  },
};

function renderAuth(ui: React.ReactElement) {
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

describe("Phase 5 Evaluation Results, Processing, Retry & History UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(interviewService, "getSession").mockResolvedValue(completedSession);
    vi.spyOn(voiceService, "getSessionTranscripts").mockResolvedValue([]);
  });

  it("displays processing card without premature scores while evaluation is running", async () => {
    vi.spyOn(evaluationService, "getSessionEvaluationStatus").mockResolvedValue({
      id: "eval-1",
      interview_session_id: "session-1",
      status: "processing",
      attempt_count: 1,
      total_questions: 1,
      answered_questions: 1,
      evaluator_provider: "ollama",
      evaluator_model: "qwen3:4b",
      error_message: "",
      processing_started_at: "2026-02-01T10:15:06Z",
      completed_at: null,
    });

    renderAuth(<InterviewResultsPage />);

    expect(await screen.findByTestId("evaluation-status-card")).toBeInTheDocument();
    expect(screen.getByText(/AI Evaluation in Progress/i)).toBeInTheDocument();
    expect(screen.queryByTestId("overall-performance-cards")).not.toBeInTheDocument();
    expect(screen.queryByText("Completed Interview Summary")).not.toBeInTheDocument();
  });

  it("displays failed state and supports retry button cleanly", async () => {
    const user = userEvent.setup();
    vi.spyOn(evaluationService, "getSessionEvaluationStatus").mockResolvedValue({
      id: "eval-1",
      interview_session_id: "session-1",
      status: "failed",
      attempt_count: 1,
      total_questions: 1,
      answered_questions: 1,
      evaluator_provider: "ollama",
      evaluator_model: "qwen3:4b",
      error_message: "Local AI model request timed out.",
      processing_started_at: "2026-02-01T10:15:06Z",
      completed_at: null,
    });
    vi.spyOn(evaluationService, "getSessionEvaluation").mockResolvedValue({
      ...fullReport,
      status: "failed",
      overall_score: null,
      error_message: "Local AI model request timed out.",
    });
    const retrySpy = vi.spyOn(evaluationService, "retryEvaluation").mockResolvedValue({
      ...fullReport,
      status: "pending",
    });

    renderAuth(<InterviewResultsPage />);

    expect(await screen.findByText(/Evaluation Needs Retry/i)).toBeInTheDocument();
    expect(screen.getByText("Local AI model request timed out.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /retry evaluation/i }));
    await waitFor(() => expect(retrySpy).toHaveBeenCalledWith("eval-1"));
  });

  it("renders overall KPIs, category chart progressbars, question accordion, and learning plan", async () => {
    vi.spyOn(evaluationService, "getSessionEvaluationStatus").mockResolvedValue({
      id: "eval-1",
      interview_session_id: "session-1",
      status: "completed",
      attempt_count: 1,
      total_questions: 1,
      answered_questions: 1,
      evaluator_provider: "ollama",
      evaluator_model: "qwen3:4b",
      error_message: "",
      processing_started_at: "2026-02-01T10:15:06Z",
      completed_at: "2026-02-01T10:16:00Z",
    });
    vi.spyOn(evaluationService, "getSessionEvaluation").mockResolvedValue(fullReport);

    renderAuth(<InterviewResultsPage />);

    expect(await screen.findByTestId("overall-performance-cards")).toBeInTheDocument();
    expect(screen.getByText("86.0")).toBeInTheDocument();
    expect(screen.getAllByText("AI-Generated Estimate").length).toBeGreaterThanOrEqual(1);

    const chart = screen.getByTestId("category-performance-chart");
    expect(chart).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: /Technical Accuracy score/i })).toBeInTheDocument();
    expect(screen.getByText("Not Applicable")).toBeInTheDocument();

    expect(screen.getByTestId("question-evaluation-accordion")).toBeInTheDocument();
    expect(screen.getByText("Row Locking Precision")).toBeInTheDocument();
    expect(screen.getByText("Suggested Stronger Answer")).toBeInTheDocument();

    expect(screen.getByTestId("improvement-plan-panel")).toBeInTheDocument();
    expect(screen.getByText("Est. 45 min total")).toBeInTheDocument();
    expect(screen.getByText("Explain deadlock recovery clearly.")).toBeInTheDocument();
  });

  it("renders historical performance trends when compatible evaluations exist", () => {
    const evaluations: InterviewEvaluationSummary[] = [
      {
        id: "e-2",
        interview_session_id: "s-2",
        target_role: "Backend Engineer",
        interview_type: "technical",
        persona: "technical_interviewer",
        experience_level: "mid",
        interview_date: "2026-02-02T10:00:00Z",
        status: "completed",
        overall_score: 86.0,
        rubric_version: "v1-technical",
        score_label: "AI-Generated Estimate",
        confidence: 0.9,
        total_questions: 2,
        answered_questions: 2,
        evaluator_provider: "ollama",
        evaluator_model: "qwen3:4b",
        completed_at: "2026-02-02T10:01:00Z",
        created_at: "2026-02-02T10:00:10Z",
      },
    ];
    const history: HistoricalPerformanceSummary = {
      total_completed_evaluations: 2,
      comparable_rubric_version: "v1-technical",
      comparable_count: 2,
      trend_available: true,
      trend_note: "Compared across 2 evaluations sharing rubric 'v1-technical'.",
      latest_overall_score: 86.0,
      score_delta: 6.0,
      average_score: 83.0,
      category_trends: [
        {
          dimension: "technical_accuracy",
          label: "Technical Accuracy",
          latest_score: 88.0,
          previous_score: 80.0,
          delta_from_previous: 8.0,
          delta_from_first: 8.0,
        },
      ],
      repeated_weaknesses: [{ title: "Isolation Trade-offs", occurrences: 2 }],
      recommended_future_focus: ["PostgreSQL MVCC"],
      timeline: [],
    };

    render(<PerformanceHistoryPanel evaluations={evaluations} historySummary={history} />);
    expect(screen.getByTestId("performance-history-panel")).toBeInTheDocument();
    expect(screen.getByText("+6.0")).toBeInTheDocument();
    expect(screen.getByText("83.0 / 100")).toBeInTheDocument();
    expect(screen.getByText("Isolation Trade-offs")).toBeInTheDocument();
  });
});
