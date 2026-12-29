import type { ExperienceLevel, InterviewPersona, InterviewType } from "@/types/interview";

export type EvaluationStatus =
  | "not_started"
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | "needs_review";

export type AnswerEvaluationStatus =
  | "answered"
  | "incomplete"
  | "unanswered"
  | "uncertain_transcript";

export interface CategoryScoreEntry {
  label: string;
  score: number | null;
  weight: number;
  applicable: boolean;
  evaluated_turns: number;
  rationale: string;
}

export interface ScoringRubric {
  rubric_version: string;
  interview_type: string;
  description: string;
  weights: Record<string, number>;
}

export interface EvaluationStrength {
  title: string;
  detail: string;
  turn_number: number;
  evidence: string;
}

export interface EvaluationImprovementArea {
  title: string;
  detail: string;
  why_it_matters: string;
  turn_number: number;
  evidence: string;
}

export interface FactualErrorItem {
  claim: string;
  correction: string;
}

export interface QuestionDimensionScore {
  score: number | null;
  applicable: boolean;
  reason: string;
}

export interface QuestionEvaluationItem {
  id: string;
  turn_number: number;
  interview_turn_id: string;
  question_text: string;
  question_type: string;
  topic: string;
  difficulty: string;
  candidate_answer: string;
  answer_status: AnswerEvaluationStatus;
  overall_question_score: number | null;
  scores: Record<string, QuestionDimensionScore>;
  strengths: string[];
  weaknesses: string[];
  factual_errors: FactualErrorItem[];
  missing_concepts: string[];
  suggested_answer: string;
  recommended_topics: string[];
  evidence: string[];
  confidence: number | null;
  is_uncertain: boolean;
  uncertainty_reason: string;
  created_at: string;
}

export interface ImprovementPlanItem {
  topic: string;
  reason: string;
  related_question: string;
  turn_number: number;
  observed_weakness: string;
  learning_objectives: string[];
  study_activity: string;
  practice_exercise: string;
  priority: "high" | "medium" | "low";
  estimated_minutes: number;
  success_criteria: string;
}

export interface ImprovementPlan {
  id: string;
  items: ImprovementPlanItem[];
  recommended_focus: string[];
  estimated_total_minutes: number;
  created_at: string;
  updated_at: string;
}

export interface InterviewEvaluationStatus {
  id: string | null;
  interview_session_id: string;
  status: EvaluationStatus;
  attempt_count: number;
  total_questions: number;
  answered_questions: number;
  evaluator_provider: string;
  evaluator_model: string;
  error_message: string;
  processing_started_at: string | null;
  completed_at: string | null;
}

export interface InterviewEvaluationSummary {
  id: string;
  interview_session_id: string;
  target_role: string;
  interview_type: InterviewType;
  persona: InterviewPersona;
  experience_level: ExperienceLevel;
  interview_date: string | null;
  status: EvaluationStatus;
  overall_score: number | null;
  rubric_version: string;
  score_label: string;
  confidence: number | null;
  total_questions: number;
  answered_questions: number;
  evaluator_provider: string;
  evaluator_model: string;
  completed_at: string | null;
  created_at: string;
}

export interface InterviewEvaluationDetail extends InterviewEvaluationSummary {
  scoring_rubric: ScoringRubric;
  category_scores: Record<string, CategoryScoreEntry>;
  strengths: EvaluationStrength[];
  improvement_areas: EvaluationImprovementArea[];
  next_interview_recommendations: string[];
  executive_summary: string;
  schema_version: string;
  error_message: string;
  attempt_count: number;
  processing_started_at: string | null;
  updated_at: string;
  question_evaluations: QuestionEvaluationItem[];
  improvement_plan: ImprovementPlan | null;
}

export interface CategoryTrendItem {
  dimension: string;
  label: string;
  latest_score: number;
  previous_score: number | null;
  delta_from_previous: number | null;
  delta_from_first: number | null;
}

export interface RepeatedWeaknessItem {
  title: string;
  occurrences: number;
}

export interface EvaluationTimelineEntry {
  evaluation_id: string;
  session_id: string;
  target_role: string;
  interview_type: InterviewType;
  rubric_version: string;
  overall_score: number;
  completed_at: string;
}

export interface HistoricalPerformanceSummary {
  total_completed_evaluations: number;
  comparable_rubric_version: string | null;
  comparable_count: number;
  trend_available: boolean;
  trend_note: string;
  latest_overall_score: number | null;
  score_delta: number | null;
  average_score: number | null;
  category_trends: CategoryTrendItem[];
  repeated_weaknesses: RepeatedWeaknessItem[];
  recommended_future_focus: string[];
  timeline: EvaluationTimelineEntry[];
}
