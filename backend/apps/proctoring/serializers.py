from rest_framework import serializers

from apps.proctoring.models import (
    ProctoringAppeal,
    ProctoringAuditLog,
    ProctoringConsent,
    ProctoringEvent,
    ProctoringPolicy,
    ProctoringReview,
    ProctoringRiskSnapshot,
    ProctoringSession,
)


class ProctoringPolicySerializer(serializers.ModelSerializer):
    """Public serializer describing configurable proctoring rules and retention."""

    class Meta:
        model = ProctoringPolicy
        fields = (
            "id",
            "name",
            "code",
            "version",
            "assessment_scope",
            "require_consent",
            "require_camera",
            "require_microphone",
            "require_fullscreen",
            "allow_browser_only_fallback",
            "sensitivity",
            "auto_pause_on_high_risk",
            "store_evidence_snapshots",
            "retention_days",
            "disclosure_summary",
        )
        read_only_fields = fields


class ProctoringConsentSerializer(serializers.ModelSerializer):
    """Consent record shown cleanly to candidate and review admins."""

    class Meta:
        model = ProctoringConsent
        fields = (
            "id",
            "accepted",
            "policy_version",
            "disclosed_sensors",
            "disclosed_local_processing",
            "disclosed_transmitted_data",
            "evidence_storage_enabled",
            "retention_days",
            "consent_text_snapshot",
            "consented_at",
        )
        read_only_fields = fields


class ProctoringEventSerializer(serializers.ModelSerializer):
    """Candidate- and admin-safe serialized telemetry event."""

    class Meta:
        model = ProctoringEvent
        fields = (
            "id",
            "event_type",
            "category",
            "classification",
            "detection_source",
            "verification_status",
            "severity",
            "confidence",
            "duration_ms",
            "occurred_at",
            "sequence_number",
            "client_event_id",
            "is_duplicate_suppressed",
            "weight_applied",
            "warning_triggered",
            "warning_level",
            "review_state",
            "related_assessment_label",
            "metadata",
        )
        read_only_fields = fields


class CandidateReviewSummarySerializer(serializers.ModelSerializer):
    """Candidate-facing review outcome; strictly excludes private_admin_notes."""

    class Meta:
        model = ProctoringReview
        fields = (
            "id",
            "status",
            "candidate_summary_note",
            "final_decision",
            "decided_at",
            "updated_at",
        )
        read_only_fields = fields


class CandidateAppealSerializer(serializers.ModelSerializer):
    """Candidate-facing appeal record; strictly excludes private_admin_notes."""

    class Meta:
        model = ProctoringAppeal
        fields = (
            "id",
            "related_event_id",
            "reason_category",
            "explanation",
            "status",
            "resolution_note",
            "resolved_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class ProctoringSessionSerializer(serializers.ModelSerializer):
    """Candidate-safe proctoring session serializer."""

    policy = ProctoringPolicySerializer(read_only=True)
    consent = ProctoringConsentSerializer(source="consent_record", read_only=True, allow_null=True)
    candidate_review = CandidateReviewSummarySerializer(
        source="review", read_only=True, allow_null=True
    )
    appeals = CandidateAppealSerializer(many=True, read_only=True)

    class Meta:
        model = ProctoringSession
        fields = (
            "id",
            "assessment_type",
            "interview_session_id",
            "placement_drive_id",
            "placement_round_id",
            "status",
            "consent_status",
            "camera_permission",
            "microphone_permission",
            "fullscreen_status",
            "vision_model_status",
            "audio_monitor_status",
            "monitoring_config",
            "browser_capabilities",
            "risk_score",
            "risk_level",
            "risk_explanation",
            "review_status",
            "warning_count",
            "technical_issue_count",
            "behavioral_event_count",
            "retention_policy_days",
            "retain_until",
            "retention_purged_at",
            "started_at",
            "ended_at",
            "created_at",
            "updated_at",
            "policy",
            "consent",
            "candidate_review",
            "appeals",
        )
        read_only_fields = fields


class ProctoringSessionCreateSerializer(serializers.Serializer):
    assessment_type = serializers.ChoiceField(choices=ProctoringSession.AssessmentType.choices)
    interview_session_id = serializers.UUIDField(required=False, allow_null=True)
    placement_round_id = serializers.UUIDField(required=False, allow_null=True)
    policy_code = serializers.SlugField(required=False, allow_blank=True, default="")
    browser_capabilities = serializers.JSONField(required=False, default=dict)

    def validate(self, attrs):
        if not attrs.get("interview_session_id") and not attrs.get("placement_round_id"):
            raise serializers.ValidationError(
                "Provide either interview_session_id or placement_round_id."
            )
        return attrs


class ProctoringConsentSubmitSerializer(serializers.Serializer):
    accepted = serializers.BooleanField()


class ProctoringPreflightUpdateSerializer(serializers.Serializer):
    camera_permission = serializers.ChoiceField(
        choices=ProctoringSession.DevicePermissionStatus.choices, required=False
    )
    microphone_permission = serializers.ChoiceField(
        choices=ProctoringSession.DevicePermissionStatus.choices, required=False
    )
    fullscreen_status = serializers.ChoiceField(
        choices=ProctoringSession.FullscreenStatus.choices, required=False
    )
    vision_model_status = serializers.ChoiceField(
        choices=ProctoringSession.MonitorCapabilityStatus.choices, required=False
    )
    audio_monitor_status = serializers.ChoiceField(
        choices=ProctoringSession.MonitorCapabilityStatus.choices, required=False
    )
    browser_capabilities = serializers.JSONField(required=False)
    start_monitoring = serializers.BooleanField(required=False, default=False)


class ProctoringAppealCreateSerializer(serializers.Serializer):
    reason_category = serializers.ChoiceField(
        choices=ProctoringAppeal.ReasonCategory.choices,
        required=False,
        default=ProctoringAppeal.ReasonCategory.FALSE_POSITIVE,
    )
    explanation = serializers.CharField(max_length=2000, trim_whitespace=True)
    related_event_id = serializers.UUIDField(required=False, allow_null=True)

    def validate_explanation(self, value: str) -> str:
        if len(value.strip()) < 10:
            raise serializers.ValidationError(
                "Please provide a clear written explanation (at least 10 characters)."
            )
        return value.strip()


class AdminAppealSerializer(serializers.ModelSerializer):
    """Full appeal view for review administrators including private_admin_notes."""

    class Meta:
        model = ProctoringAppeal
        fields = (
            "id",
            "session_id",
            "user_id",
            "related_event_id",
            "reason_category",
            "explanation",
            "status",
            "resolution_note",
            "private_admin_notes",
            "reviewed_by_id",
            "resolved_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class AdminRiskSnapshotSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProctoringRiskSnapshot
        fields = (
            "id",
            "risk_score",
            "risk_level",
            "category_scores",
            "explanation",
            "trigger_event_id",
            "created_at",
        )
        read_only_fields = fields


class AdminAuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.EmailField(source="actor.email", read_only=True, allow_null=True)

    class Meta:
        model = ProctoringAuditLog
        fields = (
            "id",
            "action",
            "target_type",
            "target_id",
            "actor_email",
            "details",
            "created_at",
        )
        read_only_fields = fields


class AdminReviewListSerializer(serializers.ModelSerializer):
    candidate_email = serializers.EmailField(source="session.user.email", read_only=True)
    candidate_name = serializers.CharField(source="session.user.full_name", read_only=True)
    assessment_type = serializers.CharField(source="session.assessment_type", read_only=True)
    risk_score = serializers.FloatField(source="session.risk_score", read_only=True)
    risk_level = serializers.CharField(source="session.risk_level", read_only=True)
    behavioral_event_count = serializers.IntegerField(
        source="session.behavioral_event_count", read_only=True
    )
    technical_issue_count = serializers.IntegerField(
        source="session.technical_issue_count", read_only=True
    )
    pending_appeals_count = serializers.SerializerMethodField()

    class Meta:
        model = ProctoringReview
        fields = (
            "id",
            "session_id",
            "status",
            "candidate_name",
            "candidate_email",
            "assessment_type",
            "risk_score",
            "risk_level",
            "behavioral_event_count",
            "technical_issue_count",
            "pending_appeals_count",
            "candidate_summary_note",
            "final_decision",
            "decided_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_pending_appeals_count(self, obj: ProctoringReview) -> int:
        return obj.session.appeals.filter(
            status__in=[
                ProctoringAppeal.Status.SUBMITTED,
                ProctoringAppeal.Status.UNDER_REVIEW,
            ]
        ).count()


class AdminReviewDetailSerializer(serializers.ModelSerializer):
    session = ProctoringSessionSerializer(read_only=True)
    candidate_email = serializers.EmailField(source="session.user.email", read_only=True)
    candidate_name = serializers.CharField(source="session.user.full_name", read_only=True)
    events = ProctoringEventSerializer(source="session.events", many=True, read_only=True)
    appeals = AdminAppealSerializer(source="session.appeals", many=True, read_only=True)
    risk_snapshots = AdminRiskSnapshotSerializer(
        source="session.risk_snapshots", many=True, read_only=True
    )
    audit_logs = AdminAuditLogSerializer(
        source="session.audit_logs", many=True, read_only=True
    )

    class Meta:
        model = ProctoringReview
        fields = (
            "id",
            "status",
            "candidate_name",
            "candidate_email",
            "candidate_summary_note",
            "private_admin_notes",
            "final_decision",
            "decided_at",
            "created_at",
            "updated_at",
            "session",
            "events",
            "appeals",
            "risk_snapshots",
            "audit_logs",
        )
        read_only_fields = fields


class AdminReviewResolveSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ProctoringSession.ReviewStatus.choices)
    candidate_summary_note = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, default=""
    )
    private_admin_notes = serializers.CharField(
        max_length=4000, required=False, allow_blank=True, default=""
    )
    final_decision = serializers.CharField(
        max_length=64, required=False, allow_blank=True, default=""
    )
    event_updates = serializers.ListField(
        child=serializers.DictField(), required=False, default=list
    )


class AdminAppealResolveSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ProctoringAppeal.Status.choices)
    resolution_note = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, default=""
    )
    private_admin_notes = serializers.CharField(
        max_length=4000, required=False, allow_blank=True, default=""
    )
