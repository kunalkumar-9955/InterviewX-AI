import type { ProctoringSessionCompact } from "@/types/proctoring";

export type InterviewType = "hr" | "technical" | "behavioral" | "mixed";
export type InterviewPersona =
  | "friendly_hr"
  | "strict_hr"
  | "technical_interviewer"
  | "senior_engineer";
export type ExperienceLevel = "intern" | "entry" | "mid" | "senior" | "lead";
export type DifficultyLevel = "easy" | "medium" | "hard";
export type InterviewStatus = "draft" | "active" | "paused" | "completed" | "cancelled";
export type InterviewResponseType =
  | "acknowledge"
  | "clarify"
  | "probe"
  | "challenge"
  | "transition"
  | "explain";

export interface InterviewTurn {
  id: string;
  turn_number: number;
  question_text: string;
  question_type: string;
  topic: string;
  difficulty: string;
  candidate_answer: string;
  answered_at: string | null;
  response_type: InterviewResponseType | "";
  spoken_response: string;
  latency_ms: number | null;
  created_at: string;
}

export interface InterviewEvaluationSummary {
  overall_summary: string;
  strengths: string[];
  areas_for_improvement: string[];
  technical_depth_summary: string;
  communication_summary: string;
  recommended_next_topics: string[];
  evidence_highlights: string[];
}

export interface InterviewSessionSummary {
  id: string;
  interview_type: InterviewType;
  persona: InterviewPersona;
  target_role: string;
  experience_level: ExperienceLevel;
  duration_minutes: number;
  initial_difficulty: DifficultyLevel;
  current_difficulty: DifficultyLevel;
  status: InterviewStatus;
  current_stage: string;
  question_count: number;
  max_questions: number;
  resume_id: string | null;
  resume_filename: string | null;
  started_at: string | null;
  paused_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InterviewSessionDetail extends InterviewSessionSummary {
  focus_topics: string[];
  current_question: string;
  current_question_type: string;
  current_topic: string;
  topics_covered: string[];
  topics_remaining: string[];
  follow_up_count: number;
  is_processing_turn: boolean;
  last_error: string;
  has_pending_answer: boolean;
  turns: InterviewTurn[];
  evaluation_summary: InterviewEvaluationSummary | null;
  placement_context?: {
    drive_id: string;
    round_id: string;
    round_number: number;
    round_name: string;
    company_name: string;
  } | null;
  proctoring_summary?: ProctoringSessionCompact | null;
}

export interface CreateInterviewPayload {
  interview_type: InterviewType;
  persona: InterviewPersona;
  target_role: string;
  experience_level: ExperienceLevel;
  duration_minutes: number;
  difficulty: DifficultyLevel;
  focus_topics: string[];
  resume_id: string | null;
}

export interface SubmitAnswerResponse {
  session: InterviewSessionDetail;
  latest_turn: InterviewTurn;
  idempotent_replay: boolean;
}
