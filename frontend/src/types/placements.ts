import type { ProctoringSessionCompact } from "@/types/proctoring";

export type CompanyCategory =
  | "it_services"
  | "product_faang"
  | "consulting"
  | "fintech"
  | "cloud_saas"
  | "enterprise";

export type ScheduleMode =
  | "accelerated_practice"
  | "multi_day_simulation"
  | "custom_schedule";

export type RoundType =
  | "aptitude"
  | "technical_test"
  | "coding"
  | "technical_interview"
  | "managerial_interview"
  | "hr_interview";

export type RoundStatus =
  | "locked"
  | "upcoming"
  | "in_progress"
  | "submitted"
  | "result_pending"
  | "qualified"
  | "not_qualified"
  | "needs_review"
  | "cancelled";

export type DriveStatus =
  | "draft"
  | "scheduled"
  | "registration_open"
  | "registered"
  | "ready"
  | "in_progress"
  | "completed"
  | "rejected"
  | "cancelled";

export type EligibilityStatus = "eligible" | "ineligible" | "unknown";

export type FinalOutcome =
  | "pending"
  | "in_progress"
  | "awaiting_results"
  | "simulated_selection"
  | "not_selected"
  | "withdrawn";

export interface RecruitmentRoundTemplate {
  id: string;
  round_number: number;
  name: string;
  round_type: RoundType;
  interview_type: string;
  persona: string;
  difficulty: "easy" | "medium" | "hard";
  duration_minutes: number;
  question_count: number;
  max_marks: number;
  passing_percentage: number;
  section_thresholds: Record<string, number>;
  negative_marking_ratio: number;
  topics: string[];
  day_offset: number;
  result_delay_minutes: number;
  preparation_guidance: string;
}

export interface CompanyRecruitmentTemplate {
  id: string;
  company: string;
  company_name: string;
  role: string;
  role_title: string;
  version: string;
  is_active: boolean;
  eligibility_criteria: Record<string, unknown>;
  scoring_criteria: Record<string, unknown>;
  qualification_thresholds: Record<string, unknown>;
  preparation_guidance: string;
  source_type: string;
  source_reference: string;
  verification_status: string;
  last_verified_at: string;
  affiliation_disclaimer: string;
  allow_fail_continuation: boolean;
  round_templates: RecruitmentRoundTemplate[];
}

export interface CompanyRole {
  id: string;
  company: string;
  title: string;
  slug: string;
  description: string;
  experience_level: string;
  required_skills: string[];
  preferred_skills: string[];
  technical_topics: string[];
  aptitude_requirements: Record<string, boolean>;
  assessment_config: Record<string, unknown>;
  interview_focus_areas: string[];
  is_active: boolean;
  active_template: CompanyRecruitmentTemplate | null;
}

export interface CompanySummary {
  id: string;
  name: string;
  slug: string;
  logo_url: string;
  industry: string;
  company_category: CompanyCategory;
  description: string;
  official_website: string;
  is_active: boolean;
  roles_count: number;
  role_titles: string[];
}

export interface CompanyDetail extends CompanySummary {
  roles: CompanyRole[];
}

export interface EligibilityInput {
  degree?: string;
  branch?: string;
  graduation_year?: number | null;
  percentage?: number | null;
  cgpa?: number | null;
  active_backlogs?: number | null;
  experience_years?: number | null;
  skills?: string[];
}

export interface EligibilityCheckResult {
  eligibility_status: EligibilityStatus;
  details: {
    checks: Array<{ criterion: string; status: string; detail: string }>;
    reasons: string[];
    missing_fields: string[];
    practice_override: boolean;
    practice_label: string;
  };
}

export interface PlacementRound {
  id: string;
  round_number: number;
  name: string;
  round_type: RoundType;
  topics: string[];
  difficulty: string;
  duration_minutes: number;
  question_count: number;
  max_marks: number;
  passing_percentage: number;
  section_thresholds: Record<string, number>;
  negative_marking_ratio: number;
  preparation_guidance: string;
  configuration_snapshot: Record<string, unknown>;
  scheduled_start_at: string | null;
  scheduled_end_at: string | null;
  result_release_at: string | null;
  status: RoundStatus;
  interview_session_id: string | null;
  result_released: boolean;
  proctoring_summary?: ProctoringSessionCompact | null;
  started_at: string | null;
  submitted_at: string | null;
  completed_at: string | null;
}

export interface PlacementDriveSummary {
  id: string;
  company: string;
  company_name: string;
  company_category: CompanyCategory;
  role: string;
  role_title: string;
  template_version: string;
  schedule_mode: ScheduleMode;
  status: DriveStatus;
  current_round_number: number;
  eligibility_status: EligibilityStatus;
  final_outcome: FinalOutcome;
  registered_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export interface PlacementDriveDetail extends PlacementDriveSummary {
  template: string;
  resume: string | null;
  resume_filename: string | null;
  template_snapshot: Record<string, unknown>;
  eligibility_details: EligibilityCheckResult["details"];
  candidate_eligibility_input: EligibilityInput;
  user_timezone: string;
  simulated_clock_offset_minutes: number;
  effective_now: string;
  rounds: PlacementRound[];
}

export interface AssessmentQuestionPublic {
  id: string;
  assessment_kind: "aptitude" | "technical" | "coding";
  question_format:
    | "mcq"
    | "multiple_select"
    | "numerical"
    | "short_answer"
    | "code_output"
    | "sql_query"
    | "conceptual"
    | "coding_problem";
  category: string;
  subject: string;
  topic: string;
  difficulty: string;
  marks: number;
  prompt: string;
  code_snippet: string;
  options: Array<{ key: string; label: string }>;
  coding_spec?: {
    languages?: string[];
    time_limit_ms?: number;
    memory_limit_mb?: number;
    input_format?: string;
    output_format?: string;
    constraints?: string[];
    examples?: Array<{ input: string; output: string; explanation?: string }>;
    starter_code?: Record<string, string>;
    visible_test_cases?: Array<{ input: string; expected_output: string }>;
  };
}

export interface CodingSampleRunResult {
  available: boolean;
  status: string;
  message: string;
  test_results: Array<Record<string, unknown>>;
  time_ms?: number | null;
  memory_kb?: number | null;
  compile_error?: string;
}

export interface CodingStaticReviewResult {
  available: boolean;
  runtime_executed: boolean;
  notice: string;
  reason?: string;
  time_complexity: string;
  space_complexity: string;
  strengths: string[];
  improvements: string[];
  summary?: string;
}

export interface AssessmentAnswerState {
  id: string;
  question_order: number;
  question: AssessmentQuestionPublic;
  selected_answer: Record<string, unknown>;
  is_marked_for_review: boolean;
  answered_at: string | null;
}

export interface CodingSubmissionItem {
  id: string;
  question: string;
  language: string;
  source_code: string;
  execution_status: string;
  execution_message: string;
  test_results: Array<Record<string, unknown>>;
  submitted_at: string;
}

export interface RoundQuestionsPayload {
  round: PlacementRound;
  attempt: {
    id: string;
    status: string;
    started_at: string;
    expires_at: string;
    remaining_seconds: number;
    submitted_at: string | null;
  } | null;
  items: AssessmentAnswerState[];
  coding_sandbox: { available: boolean; reason: string };
  coding_submissions: CodingSubmissionItem[];
}

export interface RoundResultPayload {
  round_id: string;
  round_number: number;
  name: string;
  round_type: RoundType;
  status: RoundStatus;
  result_released: boolean;
  result_release_at: string | null;
  message?: string;
  score?: number | null;
  max_marks?: number;
  percentage?: number | null;
  passing_percentage?: number;
  section_scores?: Record<
    string,
    {
      earned: number | null;
      possible: number;
      percentage: number | null;
      passed: boolean;
      minimum_required?: number;
    }
  >;
  correct_count?: number;
  incorrect_count?: number;
  unanswered_count?: number;
  negative_marks_deducted?: number;
  qualified?: boolean | null;
  feedback?: string;
  weak_topics?: string[];
  strong_topics?: string[];
  evaluation_source?: string;
  needs_admin_review?: boolean;
  announced_at?: string;
  interview_session_id?: string | null;
  answer_review?: Array<{
    question_id: string;
    question_order: number;
    prompt: string;
    question_format: string;
    subject: string;
    topic: string;
    selected_answer: Record<string, unknown>;
    correct_answer: Record<string, unknown>;
    is_correct: boolean | null;
    marks_awarded: number;
    explanation: string;
  }>;
}

export interface PlacementFinalReport {
  id: string;
  drive: string;
  company_name: string;
  role_title: string;
  template_version: string;
  outcome: FinalOutcome;
  total_rounds: number;
  completed_rounds: number;
  qualified_rounds: number;
  unsuccessful_rounds: number;
  overall_percentage: number | null;
  aptitude_score: number | null;
  technical_score: number | null;
  interview_score: number | null;
  round_breakdown: Array<{
    round_id: string;
    round_number: number;
    name: string;
    round_type: RoundType;
    status: RoundStatus;
    result_released: boolean;
    score: number | null;
    max_marks: number;
    percentage: number | null;
    passing_percentage: number;
    qualified: boolean | null;
    feedback: string;
  }>;
  strengths: string[];
  weaknesses: string[];
  recommended_study_topics: string[];
  preparation_plan: Array<{
    source_round: string;
    topic: string;
    priority: string;
    estimated_minutes: number;
    practice_exercise: string;
    success_criteria: string;
  }>;
  suggested_next_simulation: {
    company_id?: string;
    company_name?: string;
    role_id?: string | null;
    role_title?: string;
    reason?: string;
  };
  disclaimer: string;
  created_at: string;
  updated_at: string;
}

export interface PlacementHistorySummary {
  total_drives: number;
  completed_drives: number;
  simulated_selections: number;
  average_overall_percentage: number | null;
}
