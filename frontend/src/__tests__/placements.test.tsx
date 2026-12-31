import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlacementsPage from "@/app/placements/page";
import PlacementDriveOverviewPage from "@/app/placements/[driveId]/overview/page";
import PlacementRoundPage from "@/app/placements/[driveId]/round/[roundId]/page";
import PlacementDriveResultsPage from "@/app/placements/[driveId]/results/page";
import { CodingAssessment } from "@/components/placements/coding-assessment";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import { placementsService } from "@/services/placements.service";
import type { User } from "@/types/auth";
import type {
  CompanySummary,
  PlacementDriveDetail,
  PlacementFinalReport,
  PlacementRound,
  RoundQuestionsPayload,
  RoundResultPayload,
} from "@/types/placements";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/placements",
  useParams: () => ({ driveId: "drive-1", roundId: "round-1" }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const sampleUser: User = {
  id: "u-1",
  full_name: "Priya Sharma",
  email: "priya@example.com",
  is_active: true,
  date_joined: "2026-01-01T00:00:00Z",
  last_login: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  profile: {
    id: "p-1",
    profile_image: null,
    phone_number: "",
    education: "B.Tech CSE",
    current_role: "Student",
    bio: "",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
};

const sampleCompanies: CompanySummary[] = [
  {
    id: "comp-1",
    name: "TCS",
    slug: "tcs",
    logo_url: "",
    industry: "IT Services & Consulting",
    company_category: "it_services",
    description: "Enterprise engineering and campus drives.",
    official_website: "https://www.tcs.com/careers",
    is_active: true,
    roles_count: 2,
    role_titles: ["Software Engineer", "Python Developer"],
  },
  {
    id: "comp-2",
    name: "Josh Technology Group",
    slug: "josh-technology-group",
    logo_url: "",
    industry: "Product Engineering & Digital Systems",
    company_category: "enterprise",
    description:
      "Engineering-focused technology firm known for multi-stage campus drives testing C output tracing, written pseudo-code logic, core DSA coding, and deep technical problem solving.",
    official_website: "https://joshtechnologygroup.com/",
    is_active: true,
    roles_count: 3,
    role_titles: [
      "SDE — Campus Hiring (5-Stage Track)",
      "SDE — Extended Pool / On-Campus Drive (7-Stage Track)",
      "Frontend & Full-Stack Trainee (6-Stage Track)",
    ],
  },
];

const sampleRound1: PlacementRound = {
  id: "round-1",
  round_number: 1,
  name: "Aptitude Assessment",
  round_type: "aptitude",
  topics: ["Quantitative Aptitude", "Logical Reasoning"],
  difficulty: "medium",
  duration_minutes: 15,
  question_count: 1,
  max_marks: 10,
  passing_percentage: 50,
  section_thresholds: {},
  negative_marking_ratio: 0.25,
  preparation_guidance: "Practice percentages.",
  configuration_snapshot: {},
  scheduled_start_at: "2026-02-01T10:00:00Z",
  scheduled_end_at: "2026-02-01T10:15:00Z",
  result_release_at: "2026-02-01T10:00:00Z",
  status: "upcoming",
  interview_session_id: null,
  result_released: false,
  started_at: null,
  submitted_at: null,
  completed_at: null,
};

const sampleDrive: PlacementDriveDetail = {
  id: "drive-1",
  company: "comp-1",
  company_name: "TCS",
  company_category: "it_services",
  role: "role-1",
  role_title: "Software Engineer",
  template: "tpl-1",
  resume: null,
  resume_filename: null,
  template_version: "1.0.0",
  schedule_mode: "accelerated_practice",
  status: "ready",
  current_round_number: 1,
  eligibility_status: "eligible",
  final_outcome: "pending",
  registered_at: "2026-02-01T09:50:00Z",
  started_at: null,
  ended_at: null,
  created_at: "2026-02-01T09:50:00Z",
  template_snapshot: {},
  eligibility_details: {
    checks: [],
    reasons: [],
    missing_fields: [],
    practice_override: false,
    practice_label: "Eligible for Simulation",
  },
  candidate_eligibility_input: {},
  user_timezone: "UTC",
  simulated_clock_offset_minutes: 0,
  effective_now: "2026-02-01T10:00:00Z",
  rounds: [
    sampleRound1,
    {
      ...sampleRound1,
      id: "round-2",
      round_number: 2,
      name: "Technical Interview",
      round_type: "technical_interview",
      status: "locked",
    },
  ],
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

describe("Phase 6 Placement Simulator Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders company catalogue and search controls on /placements", async () => {
    vi.spyOn(placementsService, "listCompanies").mockResolvedValue(sampleCompanies);
    vi.spyOn(placementsService, "listDrives").mockResolvedValue([]);

    renderAuth(<PlacementsPage />);

    expect(await screen.findByText("TCS")).toBeInTheDocument();
    expect(screen.getByText("Josh Technology Group")).toBeInTheDocument();
    expect(screen.getByText("SDE — Extended Pool / On-Campus Drive (7-Stage Track)")).toBeInTheDocument();
    expect(screen.getByText(/not officially affiliated/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /explore roles \(2\)/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /explore roles \(3\)/i })).toBeInTheDocument();
  });

  it("displays all recruitment rounds and disclaimer before starting drive", async () => {
    const user = userEvent.setup();
    vi.spyOn(placementsService, "getDriveOverview").mockResolvedValue({
      drive: sampleDrive,
      rounds: sampleDrive.rounds,
      disclaimer: "Illustrative simulation; InterviewX AI is not affiliated.",
    });
    const startSpy = vi
      .spyOn(placementsService, "startDrive")
      .mockResolvedValue({ ...sampleDrive, status: "in_progress" });

    renderAuth(<PlacementDriveOverviewPage />);

    expect(await screen.findByTestId("placement-round-timeline")).toBeInTheDocument();
    expect(screen.getByText(/Round 1: Aptitude Assessment/i)).toBeInTheDocument();
    expect(screen.getByText(/Round 2: Technical Interview/i)).toBeInTheDocument();
    expect(screen.getByText(/not affiliated/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /start drive/i }));
    await waitFor(() => expect(startSpy).toHaveBeenCalledWith("drive-1"));
  });

  it("renders timed assessment questions, persists selection, and displays result card", async () => {
    const user = userEvent.setup();
    const qPayload: RoundQuestionsPayload = {
      round: { ...sampleRound1, status: "in_progress" },
      attempt: {
        id: "att-1",
        status: "in_progress",
        started_at: "2026-02-01T10:00:00Z",
        expires_at: "2026-02-01T10:15:00Z",
        remaining_seconds: 600,
        submitted_at: null,
      },
      items: [
        {
          id: "ans-1",
          question_order: 1,
          question: {
            id: "q-1",
            assessment_kind: "aptitude",
            question_format: "mcq",
            category: "quantitative",
            subject: "Quantitative Aptitude",
            topic: "Percentages",
            difficulty: "easy",
            marks: 10,
            prompt: "What is 20% of 250?",
            code_snippet: "",
            options: [
              { key: "A", label: "40" },
              { key: "B", label: "50" },
            ],
          },
          selected_answer: {},
          is_marked_for_review: false,
          answered_at: null,
        },
      ],
      coding_sandbox: { available: false, reason: "Unavailable" },
      coding_submissions: [],
    };
    const resultPayload: RoundResultPayload = {
      round_id: "round-1",
      round_number: 1,
      name: "Aptitude Assessment",
      round_type: "aptitude",
      status: "qualified",
      result_released: true,
      result_release_at: "2026-02-01T10:00:00Z",
      score: 10,
      max_marks: 10,
      percentage: 100,
      passing_percentage: 50,
      qualified: true,
      feedback: "Qualified cleanly.",
      correct_count: 1,
      incorrect_count: 0,
      unanswered_count: 0,
    };

    vi.spyOn(placementsService, "getRoundQuestions")
      .mockResolvedValueOnce(qPayload)
      .mockResolvedValue({
        ...qPayload,
        round: { ...sampleRound1, status: "qualified" },
      });
    const saveSpy = vi.spyOn(placementsService, "saveRoundAnswers").mockResolvedValue({
      attempt_id: "att-1",
      status: "in_progress",
      auto_expired: false,
    });
    const submitSpy = vi.spyOn(placementsService, "submitRound").mockResolvedValue({
      idempotent_replay: false,
      round: { ...sampleRound1, status: "qualified" },
      drive: sampleDrive,
      result: resultPayload,
    });
    vi.spyOn(placementsService, "getRoundResult").mockResolvedValue(resultPayload);

    renderAuth(<PlacementRoundPage />);

    expect(await screen.findByTestId("assessment-runner")).toBeInTheDocument();
    expect(screen.getByTestId("assessment-timer")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: /B 50/i }));
    await waitFor(() =>
      expect(saveSpy).toHaveBeenCalledWith("drive-1", "round-1", [
        { question_id: "q-1", selected_answer: { key: "B" }, is_marked_for_review: false },
      ])
    );

    await user.click(screen.getByRole("button", { name: /finish & submit/i }));
    await user.click(screen.getByRole("button", { name: /confirm submission/i }));
    await waitFor(() => expect(submitSpy).toHaveBeenCalled());
    expect(await screen.findByTestId("round-result-card")).toBeInTheDocument();
  });

  it("renders final placement report with disclaimer and preparation plan", async () => {
    const finalReport: PlacementFinalReport = {
      id: "rep-1",
      drive: "drive-1",
      company_name: "TCS",
      role_title: "Software Engineer",
      template_version: "1.0.0",
      outcome: "simulated_selection",
      total_rounds: 2,
      completed_rounds: 2,
      qualified_rounds: 2,
      unsuccessful_rounds: 0,
      overall_percentage: 85,
      aptitude_score: 90,
      technical_score: 80,
      interview_score: null,
      round_breakdown: [],
      strengths: ["Percentages & Ratios"],
      weaknesses: ["SQL Optimization"],
      recommended_study_topics: ["SQL Optimization"],
      preparation_plan: [
        {
          source_round: "Technical Assessment",
          topic: "SQL Optimization",
          priority: "high",
          estimated_minutes: 40,
          practice_exercise: "Practice EXPLAIN ANALYZE queries.",
          success_criteria: "Score >= 80%",
        },
      ],
      suggested_next_simulation: {},
      disclaimer: "Simulated outcome; not an official company hiring decision.",
      created_at: "2026-02-01T10:30:00Z",
      updated_at: "2026-02-01T10:30:00Z",
    };

    vi.spyOn(placementsService, "getDriveResults").mockResolvedValue({
      drive: sampleDrive,
      final_report: finalReport,
      round_results: [],
    });

    renderAuth(<PlacementDriveResultsPage />);

    expect(await screen.findByTestId("final-placement-report")).toBeInTheDocument();
    expect(screen.getByText("Simulated Selection")).toBeInTheDocument();
    expect(screen.getAllByText("SQL Optimization").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/not an official company hiring decision/i)).toBeInTheDocument();
  });

  it("renders multi-language DSA coding IDE with honest unavailable sandbox & static review", async () => {
    const user = userEvent.setup();
    const runSpy = vi.fn().mockResolvedValue({
      available: false,
      status: "execution_unavailable",
      message: "Docker Engine is not installed on this host.",
      test_results: [],
    });
    const submitSpy = vi.fn().mockResolvedValue(undefined);
    const reviewSpy = vi.fn().mockResolvedValue({
      available: true,
      runtime_executed: false,
      notice: "AI static analysis only — automated compiler/runtime test execution did not occur here.",
      time_complexity: "O(N)",
      space_complexity: "O(1)",
      strengths: ["Single pass scan"],
      improvements: ["Handle empty input explicitly"],
      summary: "Clean linear scan structure.",
    });

    const codingItems = [
      {
        id: "ans-code-1",
        question_order: 1,
        selected_answer: {},
        is_marked_for_review: false,
        answered_at: null,
        question: {
          id: "q-code-1",
          assessment_kind: "coding" as const,
          question_format: "coding_problem" as const,
          category: "coding",
          subject: "DSA",
          topic: "Hash Map",
          difficulty: "medium",
          marks: 50,
          prompt: "Find first unique character index.",
          code_snippet: "def solve(): pass",
          options: [],
          coding_spec: {
            languages: ["c", "cpp", "java", "python", "javascript"],
            time_limit_ms: 2000,
            memory_limit_mb: 256,
            input_format: "Single lowercase string",
            output_format: "0-based index or -1",
            constraints: ["1 <= len(s) <= 10^5"],
            examples: [{ input: "interviewx", output: "1" }],
            starter_code: {
              c: "#include <stdio.h>\nint main(void) { return 0; }",
              cpp: "#include <iostream>\nint main() { return 0; }",
              java: "public class Main { public static void main(String[] a) {} }",
              python: "def first_unique_char(s: str) -> int:\n    return -1",
              javascript: "console.log(-1);",
            },
          },
        },
      },
    ];

    render(
      <CodingAssessment
        items={codingItems}
        sandboxAvailable={false}
        sandboxReason="Docker Engine is not installed on this host."
        submissions={[]}
        isSubmittingCode={false}
        isFinalizingRound={false}
        onRunSampleTests={runSpy}
        onReviewStatic={reviewSpy}
        onSubmitCode={submitSpy}
        onFinalizeRound={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByText(/Isolated Code Execution Runner Unavailable/i)).toBeInTheDocument();
    expect(screen.getByText("Single lowercase string")).toBeInTheDocument();

    const langSelect = screen.getByLabelText(/Programming language/i);
    await user.selectOptions(langSelect, "cpp");
    expect(screen.getByLabelText("Source code editor")).toHaveValue(
      "#include <iostream>\nint main() { return 0; }"
    );

    await user.click(screen.getByRole("button", { name: /Run Sample Tests/i }));
    await waitFor(() => expect(runSpy).toHaveBeenCalledWith("q-code-1", "cpp", "#include <iostream>\nint main() { return 0; }", null));
    expect(await screen.findByTestId("coding-sample-run-output")).toHaveTextContent(
      /Docker Engine is not installed/i
    );

    // Toggle custom stdin input and run code
    await user.click(screen.getByLabelText(/Use custom stdin input/i));
    await user.type(screen.getByRole("textbox", { name: /Custom stdin input/i }), "hello");
    runSpy.mockResolvedValueOnce({
      available: true,
      status: "accepted",
      message: "Executed successfully with custom input in isolated Docker sandbox.",
      time_ms: 112.4,
      test_results: [
        {
          test_case: 1,
          is_custom: true,
          passed: true,
          timed_out: false,
          time_ms: 112.4,
          input: "hello",
          actual_output: "hello",
          error: "",
        },
      ],
    });
    await user.click(screen.getByRole("button", { name: /^Run Code$/i }));
    await waitFor(() =>
      expect(runSpy).toHaveBeenCalledWith("q-code-1", "cpp", "#include <iostream>\nint main() { return 0; }", "hello")
    );
    expect(await screen.findByTestId("coding-sample-run-output")).toHaveTextContent(/Custom Execution/i);

    // Simulate runtime error & expected/actual output display
    runSpy.mockResolvedValueOnce({
      available: true,
      status: "runtime_error",
      message: "Runtime Error: 0/1 test case(s) passed in isolated Docker sandbox.",
      time_ms: 42.5,
      test_results: [
        {
          test_case: 1,
          passed: false,
          timed_out: false,
          time_ms: 42.5,
          expected_output: "1",
          actual_output: "-1",
          error: "ZeroDivisionError: division by zero",
        },
      ],
    });
    await user.click(screen.getByRole("button", { name: /^Run Code$/i }));
    expect(await screen.findByTestId("coding-sample-run-output")).toHaveTextContent(
      /ZeroDivisionError: division by zero/i
    );

    await user.click(screen.getByRole("button", { name: /AI Complexity Review/i }));
    expect(await screen.findByTestId("coding-static-review")).toHaveTextContent(
      /No Runtime Execution/i
    );

    await user.click(screen.getByRole("button", { name: /Submit Solution/i }));
    await waitFor(() => expect(submitSpy).toHaveBeenCalledWith("q-code-1", "cpp", "#include <iostream>\nint main() { return 0; }"));
  });
});
