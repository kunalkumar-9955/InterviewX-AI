export type ProctoringAssessmentType =
  | "standalone_interview"
  | "placement_interview"
  | "aptitude"
  | "technical_test"
  | "coding";

export type ProctoringSessionStatus =
  | "awaiting_consent"
  | "preflight"
  | "active"
  | "paused"
  | "completed"
  | "aborted"
  | "expired";

export type ConsentStatus = "pending" | "accepted" | "declined" | "withdrawn";

export type SensorPermissionStatus =
  | "not_requested"
  | "granted"
  | "denied"
  | "unavailable"
  | "disconnected";

export type FullscreenStatus =
  | "unknown"
  | "entered"
  | "exited"
  | "unsupported"
  | "denied";

export type MonitorCapabilityStatus =
  | "inactive"
  | "ready"
  | "active"
  | "unavailable"
  | "error";

export type ProctoringRiskLevel =
  | "low"
  | "moderate"
  | "elevated"
  | "high"
  | "needs_human_review";

export type ProctoringReviewStatus =
  | "not_required"
  | "pending_review"
  | "under_review"
  | "cleared"
  | "flagged_confirmed"
  | "inconclusive"
  | "needs_more_info";

export type ProctoringAppealStatus =
  | "submitted"
  | "under_review"
  | "accepted"
  | "rejected"
  | "needs_more_info";

export type ProctoringEventReviewState =
  | "unreviewed"
  | "valid"
  | "invalid"
  | "inconclusive";

export type ProctoringEventType =
  | "tab_hidden"
  | "window_blur"
  | "fullscreen_entered"
  | "fullscreen_exited"
  | "copy_attempt"
  | "paste_attempt"
  | "context_menu_attempt"
  | "shortcut_attempt"
  | "page_unload"
  | "unexpected_reload"
  | "face_present"
  | "face_absent"
  | "multiple_faces"
  | "offscreen_gaze"
  | "head_pose_away"
  | "vision_unavailable"
  | "camera_disconnected"
  | "speech_detected"
  | "background_speech_indicator"
  | "multiple_speakers_indicator"
  | "excessive_background_noise"
  | "mic_disconnected"
  | "audio_interruption"
  | "audio_monitor_unavailable"
  | "monitoring_paused"
  | "monitoring_resumed"
  | "technical_failure"
  | "recovery_succeeded";

export interface ProctoringPolicy {
  id: string;
  name: string;
  code: string;
  version: string;
  assessment_scope: string;
  require_consent: boolean;
  require_camera: boolean;
  require_microphone: boolean;
  require_fullscreen: boolean;
  allow_browser_only_fallback: boolean;
  sensitivity: "low" | "balanced" | "strict";
  auto_pause_on_high_risk: boolean;
  store_evidence_snapshots: boolean;
  retention_days: number;
  disclosure_summary: string;
}

export interface ProctoringConsent {
  id: string;
  accepted: boolean;
  policy_version: string;
  disclosed_sensors: string[];
  disclosed_local_processing: string;
  disclosed_transmitted_data: string;
  evidence_storage_enabled: boolean;
  retention_days: number;
  consent_text_snapshot: string;
  consented_at: string;
}

export interface ProctoringEvent {
  id: string;
  event_type: ProctoringEventType | string;
  category: "browser" | "vision" | "audio" | "technical" | "lifecycle";
  classification: "behavioral_indicator" | "technical_issue" | "lifecycle" | "informational";
  detection_source: string;
  verification_status: "confirmed" | "uncertain" | "unavailable";
  severity: "info" | "low" | "medium" | "high";
  confidence: number;
  duration_ms: number;
  occurred_at: string;
  sequence_number: number;
  client_event_id: string;
  is_duplicate_suppressed: boolean;
  weight_applied: number;
  warning_triggered: boolean;
  warning_level: string;
  review_state: ProctoringEventReviewState;
  related_assessment_label: string;
  metadata: Record<string, unknown>;
}

export interface CandidateProctoringReview {
  id: string;
  status: ProctoringReviewStatus;
  candidate_summary_note: string;
  final_decision: string;
  decided_at: string | null;
  updated_at: string;
}

export interface CandidateProctoringAppeal {
  id: string;
  related_event_id: string | null;
  reason_category:
    | "technical_issue"
    | "environment_noise"
    | "accessibility_need"
    | "false_positive"
    | "other";
  explanation: string;
  status: ProctoringAppealStatus;
  resolution_note: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProctoringSessionCompact {
  id: string;
  status: ProctoringSessionStatus;
  consent_status: ConsentStatus;
  policy_code: string;
  risk_score: number;
  risk_level: ProctoringRiskLevel;
  review_status: ProctoringReviewStatus;
  behavioral_event_count: number;
  technical_issue_count: number;
}

export interface ProctoringSession {
  id: string;
  assessment_type: ProctoringAssessmentType;
  interview_session_id: string | null;
  placement_drive_id: string | null;
  placement_round_id: string | null;
  status: ProctoringSessionStatus;
  consent_status: ConsentStatus;
  camera_permission: SensorPermissionStatus;
  microphone_permission: SensorPermissionStatus;
  fullscreen_status: FullscreenStatus;
  vision_model_status: MonitorCapabilityStatus;
  audio_monitor_status: MonitorCapabilityStatus;
  monitoring_config: Record<string, unknown>;
  browser_capabilities: Record<string, unknown>;
  risk_score: number;
  risk_level: ProctoringRiskLevel;
  risk_explanation: {
    category_scores?: Record<string, number>;
    independent_categories?: string[];
    explanation?: string;
    disclaimer?: string;
  };
  review_status: ProctoringReviewStatus;
  warning_count: number;
  technical_issue_count: number;
  behavioral_event_count: number;
  retention_policy_days: number;
  retain_until: string | null;
  retention_purged_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
  policy: ProctoringPolicy;
  consent: ProctoringConsent | null;
  candidate_review: CandidateProctoringReview | null;
  appeals: CandidateProctoringAppeal[];
}

export interface ProctoringEventInput {
  event_type: ProctoringEventType | string;
  confidence?: number;
  duration_ms?: number;
  verification_status?: "confirmed" | "uncertain" | "unavailable";
  detection_source?: string;
  severity?: "info" | "low" | "medium" | "high";
  occurred_at?: string;
  client_event_id?: string;
  related_assessment_label?: string;
  metadata?: Record<string, unknown>;
}

export interface ProctoringEventIngestResponse {
  created_count: number;
  skipped_duplicates: number;
  events: ProctoringEvent[];
  risk_score: number;
  risk_level: ProctoringRiskLevel;
  review_status: ProctoringReviewStatus;
  session_status: ProctoringSessionStatus;
  warning_triggered: boolean;
  warning_level: string;
  warning_message: string;
  auto_paused: boolean;
}

export interface ProctoringSummaryPayload {
  session: ProctoringSession;
  events: ProctoringEvent[];
  disclaimer: string;
}

export interface AdminReviewListItem {
  id: string;
  session_id: string;
  status: ProctoringReviewStatus;
  candidate_name: string;
  candidate_email: string;
  assessment_type: ProctoringAssessmentType;
  risk_score: number;
  risk_level: ProctoringRiskLevel;
  behavioral_event_count: number;
  technical_issue_count: number;
  pending_appeals_count: number;
  candidate_summary_note: string;
  final_decision: string;
  decided_at: string | null;
  updated_at: string;
}

export interface AdminAppealRecord extends CandidateProctoringAppeal {
  session_id: string;
  user_id: string;
  private_admin_notes: string;
  reviewed_by_id: string | null;
}

export interface AdminAuditLogRecord {
  id: string;
  action: string;
  target_type: string;
  target_id: string;
  actor_email: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AdminReviewDetail {
  id: string;
  status: ProctoringReviewStatus;
  candidate_name: string;
  candidate_email: string;
  candidate_summary_note: string;
  private_admin_notes: string;
  final_decision: string;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
  session: ProctoringSession;
  events: ProctoringEvent[];
  appeals: AdminAppealRecord[];
  risk_snapshots: Array<{
    id: string;
    risk_score: number;
    risk_level: ProctoringRiskLevel;
    category_scores: Record<string, number>;
    explanation: string;
    trigger_event_id: string | null;
    created_at: string;
  }>;
  audit_logs: AdminAuditLogRecord[];
}
