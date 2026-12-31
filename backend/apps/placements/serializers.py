from typing import Any

from rest_framework import serializers

from apps.placements.models import (
    AssessmentAnswer,
    AssessmentAttempt,
    AssessmentQuestion,
    CodingSubmission,
    Company,
    CompanyRecruitmentTemplate,
    CompanyRole,
    PlacementAuditEvent,
    PlacementDrive,
    PlacementFinalReport,
    PlacementRound,
    PlacementRoundResult,
    RecruitmentRoundTemplate,
)
from apps.resumes.models import Resume


class RecruitmentRoundTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = RecruitmentRoundTemplate
        fields = (
            "id",
            "round_number",
            "name",
            "round_type",
            "interview_type",
            "persona",
            "difficulty",
            "duration_minutes",
            "question_count",
            "max_marks",
            "passing_percentage",
            "section_thresholds",
            "negative_marking_ratio",
            "topics",
            "day_offset",
            "result_delay_minutes",
            "preparation_guidance",
        )
        read_only_fields = fields


class CompanyRecruitmentTemplateSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="company.name", read_only=True)
    role_title = serializers.CharField(source="role.title", read_only=True)
    round_templates = RecruitmentRoundTemplateSerializer(many=True, read_only=True)

    class Meta:
        model = CompanyRecruitmentTemplate
        fields = (
            "id",
            "company",
            "company_name",
            "role",
            "role_title",
            "version",
            "is_active",
            "eligibility_criteria",
            "scoring_criteria",
            "qualification_thresholds",
            "preparation_guidance",
            "source_type",
            "source_reference",
            "verification_status",
            "last_verified_at",
            "affiliation_disclaimer",
            "allow_fail_continuation",
            "round_templates",
        )
        read_only_fields = fields


class CompanyRoleSerializer(serializers.ModelSerializer):
    active_template = serializers.SerializerMethodField()

    class Meta:
        model = CompanyRole
        fields = (
            "id",
            "company",
            "title",
            "slug",
            "description",
            "experience_level",
            "required_skills",
            "preferred_skills",
            "technical_topics",
            "aptitude_requirements",
            "assessment_config",
            "interview_focus_areas",
            "is_active",
            "active_template",
        )
        read_only_fields = fields

    def get_active_template(self, obj: CompanyRole) -> dict[str, Any] | None:
        tpl = obj.templates.filter(is_active=True).order_by("-created_at").first()
        if tpl is None:
            return None
        return CompanyRecruitmentTemplateSerializer(tpl).data


class CompanyListSerializer(serializers.ModelSerializer):
    roles_count = serializers.SerializerMethodField()
    role_titles = serializers.SerializerMethodField()

    class Meta:
        model = Company
        fields = (
            "id",
            "name",
            "slug",
            "logo_url",
            "industry",
            "company_category",
            "description",
            "official_website",
            "is_active",
            "roles_count",
            "role_titles",
        )
        read_only_fields = fields

    def get_roles_count(self, obj: Company) -> int:
        return obj.roles.filter(is_active=True).count()

    def get_role_titles(self, obj: Company) -> list[str]:
        return [r.title for r in obj.roles.filter(is_active=True)]


class CompanyDetailSerializer(CompanyListSerializer):
    roles = CompanyRoleSerializer(many=True, read_only=True)

    class Meta(CompanyListSerializer.Meta):
        fields = CompanyListSerializer.Meta.fields + ("roles",)


class EligibilityInputSerializer(serializers.Serializer):
    degree = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    branch = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    graduation_year = serializers.IntegerField(
        min_value=1995, max_value=2035, required=False, allow_null=True, default=None
    )
    percentage = serializers.FloatField(
        min_value=0.0, max_value=100.0, required=False, allow_null=True, default=None
    )
    cgpa = serializers.FloatField(
        min_value=0.0, max_value=10.0, required=False, allow_null=True, default=None
    )
    active_backlogs = serializers.IntegerField(
        min_value=0, max_value=50, required=False, allow_null=True, default=None
    )
    experience_years = serializers.FloatField(
        min_value=0.0, max_value=50.0, required=False, allow_null=True, default=None
    )
    skills = serializers.ListField(
        child=serializers.CharField(max_length=60, trim_whitespace=True),
        required=False,
        default=list,
    )


class CreatePlacementDriveSerializer(serializers.Serializer):
    company_id = serializers.UUIDField()
    role_id = serializers.UUIDField()
    template_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    resume_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    schedule_mode = serializers.ChoiceField(
        choices=PlacementDrive.ScheduleMode.choices,
        default=PlacementDrive.ScheduleMode.ACCELERATED,
    )
    candidate_eligibility_input = EligibilityInputSerializer(required=False, default=dict)
    practice_override = serializers.BooleanField(required=False, default=False)
    allow_duplicate_active = serializers.BooleanField(required=False, default=False)
    user_timezone = serializers.CharField(max_length=64, required=False, default="UTC")
    custom_schedules = serializers.ListField(
        child=serializers.DictField(), required=False, default=list
    )

    def validate_resume_id(self, value):
        if value is None:
            return None
        user = self.context["request"].user
        resume = Resume.objects.filter(id=value, user=user).select_related("extracted_profile").first()
        if resume is None:
            raise serializers.ValidationError("Selected resume was not found for your account.")
        if resume.processing_status != Resume.ProcessingStatus.COMPLETED:
            raise serializers.ValidationError(
                "Selected resume must complete text extraction before linking to a placement drive."
            )
        return resume


class PlacementRoundSerializer(serializers.ModelSerializer):
    interview_session_id = serializers.UUIDField(read_only=True, allow_null=True)
    result_released = serializers.SerializerMethodField()
    proctoring_summary = serializers.SerializerMethodField()

    class Meta:
        model = PlacementRound
        fields = (
            "id",
            "round_number",
            "name",
            "round_type",
            "topics",
            "difficulty",
            "duration_minutes",
            "question_count",
            "max_marks",
            "passing_percentage",
            "section_thresholds",
            "negative_marking_ratio",
            "preparation_guidance",
            "configuration_snapshot",
            "scheduled_start_at",
            "scheduled_end_at",
            "result_release_at",
            "status",
            "interview_session_id",
            "result_released",
            "proctoring_summary",
            "started_at",
            "submitted_at",
            "completed_at",
        )
        read_only_fields = fields

    def get_result_released(self, obj: PlacementRound) -> bool:
        res = getattr(obj, "round_result", None)
        if res is None:
            return False
        return res.is_released_for_drive(obj.drive)

    def get_proctoring_summary(self, obj: PlacementRound):
        from apps.proctoring.services.session_service import serialize_compact_proctoring_summary

        ps = obj.proctoring_sessions.select_related("policy").order_by("-created_at").first()
        return serialize_compact_proctoring_summary(ps)


class PlacementDriveListSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="company.name", read_only=True)
    company_category = serializers.CharField(source="company.company_category", read_only=True)
    role_title = serializers.CharField(source="role.title", read_only=True)

    class Meta:
        model = PlacementDrive
        fields = (
            "id",
            "company",
            "company_name",
            "company_category",
            "role",
            "role_title",
            "template_version",
            "schedule_mode",
            "status",
            "current_round_number",
            "eligibility_status",
            "final_outcome",
            "registered_at",
            "started_at",
            "ended_at",
            "created_at",
        )
        read_only_fields = fields


class PlacementDriveDetailSerializer(PlacementDriveListSerializer):
    rounds = PlacementRoundSerializer(many=True, read_only=True)
    resume_filename = serializers.SerializerMethodField()
    effective_now = serializers.SerializerMethodField()

    class Meta(PlacementDriveListSerializer.Meta):
        fields = PlacementDriveListSerializer.Meta.fields + (
            "template",
            "resume",
            "resume_filename",
            "template_snapshot",
            "eligibility_details",
            "candidate_eligibility_input",
            "user_timezone",
            "simulated_clock_offset_minutes",
            "effective_now",
            "rounds",
        )

    def get_resume_filename(self, obj: PlacementDrive) -> str | None:
        return obj.resume.original_filename if obj.resume else None

    def get_effective_now(self, obj: PlacementDrive) -> str:
        return obj.effective_now().isoformat()


class AssessmentQuestionPublicSerializer(serializers.ModelSerializer):
    """Public assessment question serializer — strictly strips answers and hidden test cases."""

    coding_spec = serializers.SerializerMethodField()

    class Meta:
        model = AssessmentQuestion
        fields = (
            "id",
            "assessment_kind",
            "question_format",
            "category",
            "subject",
            "topic",
            "difficulty",
            "marks",
            "prompt",
            "code_snippet",
            "options",
            "coding_spec",
        )
        read_only_fields = fields

    def get_coding_spec(self, obj: AssessmentQuestion) -> dict[str, Any]:
        spec = dict(obj.coding_spec or {})
        spec.pop("hidden_test_cases", None)
        return spec


class AssessmentAnswerStateSerializer(serializers.ModelSerializer):
    question = AssessmentQuestionPublicSerializer(read_only=True)

    class Meta:
        model = AssessmentAnswer
        fields = (
            "id",
            "question_order",
            "question",
            "selected_answer",
            "is_marked_for_review",
            "answered_at",
        )
        read_only_fields = fields


class SaveAnswersBatchSerializer(serializers.Serializer):
    answers = serializers.ListField(child=serializers.DictField(), min_length=1, max_length=100)


class CodingSubmissionCreateSerializer(serializers.Serializer):
    question_id = serializers.UUIDField()
    language = serializers.ChoiceField(
        choices=["c", "cpp", "java", "python", "javascript", "sql"],
        default="python",
    )
    source_code = serializers.CharField(max_length=20000, trim_whitespace=False)


class CodingRunRequestSerializer(CodingSubmissionCreateSerializer):
    custom_input = serializers.CharField(
        max_length=4096, required=False, allow_blank=True, default=None, allow_null=True, trim_whitespace=False
    )


class CodingSubmissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CodingSubmission
        fields = (
            "id",
            "question",
            "language",
            "source_code",
            "execution_status",
            "execution_message",
            "test_results",
            "submitted_at",
        )
        read_only_fields = fields


class PlacementFinalReportSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="drive.company.name", read_only=True)
    role_title = serializers.CharField(source="drive.role.title", read_only=True)
    template_version = serializers.CharField(source="drive.template_version", read_only=True)

    class Meta:
        model = PlacementFinalReport
        fields = (
            "id",
            "drive",
            "company_name",
            "role_title",
            "template_version",
            "outcome",
            "total_rounds",
            "completed_rounds",
            "qualified_rounds",
            "unsuccessful_rounds",
            "overall_percentage",
            "aptitude_score",
            "technical_score",
            "interview_score",
            "round_breakdown",
            "strengths",
            "weaknesses",
            "recommended_study_topics",
            "preparation_plan",
            "suggested_next_simulation",
            "disclaimer",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields


class AdminCompanySerializer(serializers.ModelSerializer):
    class Meta:
        model = Company
        fields = (
            "id",
            "name",
            "slug",
            "logo_url",
            "industry",
            "company_category",
            "description",
            "official_website",
            "is_active",
        )


class AdminCompanyRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanyRole
        fields = (
            "id",
            "company",
            "title",
            "slug",
            "description",
            "experience_level",
            "required_skills",
            "preferred_skills",
            "technical_topics",
            "aptitude_requirements",
            "assessment_config",
            "interview_focus_areas",
            "is_active",
        )
        read_only_fields = ("id", "company")


class AdminRoundTemplateInputSerializer(serializers.Serializer):
    round_number = serializers.IntegerField(min_value=1, max_value=12)
    name = serializers.CharField(max_length=120)
    round_type = serializers.ChoiceField(choices=RecruitmentRoundTemplate.RoundType.choices)
    interview_type = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    persona = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    difficulty = serializers.ChoiceField(choices=["easy", "medium", "hard"], default="medium")
    duration_minutes = serializers.IntegerField(min_value=5, max_value=180, default=20)
    question_count = serializers.IntegerField(min_value=1, max_value=100, default=6)
    max_marks = serializers.FloatField(min_value=1.0, max_value=1000.0, default=100.0)
    passing_percentage = serializers.FloatField(min_value=0.0, max_value=100.0, default=55.0)
    negative_marking_ratio = serializers.FloatField(min_value=0.0, max_value=1.0, default=0.0)
    topics = serializers.ListField(child=serializers.CharField(max_length=80), default=list)
    day_offset = serializers.IntegerField(min_value=0, max_value=60, default=0)
    result_delay_minutes = serializers.IntegerField(min_value=0, max_value=10080, default=0)
    preparation_guidance = serializers.CharField(required=False, allow_blank=True, default="")


class AdminTemplateCreateSerializer(serializers.Serializer):
    company_id = serializers.UUIDField()
    role_id = serializers.UUIDField()
    version = serializers.CharField(max_length=32, default="1.0.0")
    is_active = serializers.BooleanField(default=True)
    eligibility_criteria = serializers.DictField(required=False, default=dict)
    source_type = serializers.ChoiceField(
        choices=CompanyRecruitmentTemplate.SourceType.choices,
        default=CompanyRecruitmentTemplate.SourceType.ILLUSTRATIVE_SIMULATION,
    )
    source_reference = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    verification_status = serializers.ChoiceField(
        choices=CompanyRecruitmentTemplate.VerificationStatus.choices,
        default=CompanyRecruitmentTemplate.VerificationStatus.ILLUSTRATIVE,
    )
    preparation_guidance = serializers.CharField(required=False, allow_blank=True, default="")
    allow_fail_continuation = serializers.BooleanField(default=False)
    rounds = AdminRoundTemplateInputSerializer(many=True, min_length=1)


class PlacementAuditEventSerializer(serializers.ModelSerializer):
    actor_email = serializers.SerializerMethodField()

    class Meta:
        model = PlacementAuditEvent
        fields = ("id", "actor_email", "drive", "company", "action", "details", "created_at")
        read_only_fields = fields

    def get_actor_email(self, obj: PlacementAuditEvent) -> str | None:
        return obj.actor.email if obj.actor else None
