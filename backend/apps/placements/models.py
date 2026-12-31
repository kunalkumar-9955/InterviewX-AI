import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.common.models import TimeStampedModel


class Company(TimeStampedModel):
    """Company profile in the InterviewX AI placement simulation catalogue."""

    class Category(models.TextChoices):
        IT_SERVICES = "it_services", "IT Services & Consulting"
        PRODUCT_FAANG = "product_faang", "Product & Cloud Engineering"
        CONSULTING = "consulting", "Technology Consulting"
        FINTECH = "fintech", "FinTech & Banking Tech"
        CLOUD_SAAS = "cloud_saas", "Cloud & SaaS"
        ENTERPRISE = "enterprise", "Enterprise Software"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=150, unique=True, db_index=True)
    slug = models.SlugField(max_length=160, unique=True)
    logo_url = models.URLField(max_length=500, blank=True, default="")
    industry = models.CharField(max_length=120)
    company_category = models.CharField(
        max_length=32, choices=Category.choices, default=Category.IT_SERVICES
    )
    description = models.TextField()
    official_website = models.URLField(max_length=500, blank=True, default="")
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = "placement_companies"
        ordering = ["name"]
        verbose_name_plural = "Companies"

    def __str__(self) -> str:
        return self.name


class CompanyRole(TimeStampedModel):
    """Configurable job role offered under a company template."""

    class ExperienceLevel(models.TextChoices):
        INTERN = "intern", "Intern"
        ENTRY = "entry", "Entry Level / Fresher"
        MID = "mid", "Mid Level"
        SENIOR = "senior", "Senior"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(
        Company, on_delete=models.CASCADE, related_name="roles", db_index=True
    )
    title = models.CharField(max_length=150)
    slug = models.SlugField(max_length=160)
    description = models.TextField()
    experience_level = models.CharField(
        max_length=20, choices=ExperienceLevel.choices, default=ExperienceLevel.ENTRY
    )
    required_skills = models.JSONField(default=list)
    preferred_skills = models.JSONField(default=list)
    technical_topics = models.JSONField(default=list)
    aptitude_requirements = models.JSONField(default=dict)
    assessment_config = models.JSONField(default=dict)
    interview_focus_areas = models.JSONField(default=list)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = "placement_company_roles"
        ordering = ["company__name", "title"]
        constraints = [
            models.UniqueConstraint(
                fields=["company", "slug"],
                name="placement_role_company_slug_uniq",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.company.name} — {self.title}"


class CompanyRecruitmentTemplate(TimeStampedModel):
    """Versioned company+role recruitment pattern with explicit source verification."""

    class SourceType(models.TextChoices):
        OFFICIAL_CAREERS = "official_careers", "Official Careers Documentation"
        PUBLIC_CAMPUS_PATTERN = "public_campus_pattern", "Publicly Documented Campus Pattern"
        ILLUSTRATIVE_SIMULATION = "illustrative_simulation", "Illustrative Simulation Pattern"

    class VerificationStatus(models.TextChoices):
        VERIFIED_PUBLIC = "verified_public", "Public Pattern Referenced"
        ILLUSTRATIVE = "illustrative_simulation", "Illustrative Simulation"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(
        Company, on_delete=models.CASCADE, related_name="templates", db_index=True
    )
    role = models.ForeignKey(
        CompanyRole, on_delete=models.CASCADE, related_name="templates", db_index=True
    )
    version = models.CharField(max_length=32, default="1.0.0")
    is_active = models.BooleanField(default=True, db_index=True)

    eligibility_criteria = models.JSONField(default=dict)
    scoring_criteria = models.JSONField(default=dict)
    qualification_thresholds = models.JSONField(default=dict)
    preparation_guidance = models.TextField(blank=True, default="")

    source_type = models.CharField(
        max_length=32,
        choices=SourceType.choices,
        default=SourceType.ILLUSTRATIVE_SIMULATION,
    )
    source_reference = models.CharField(max_length=500, blank=True, default="")
    verification_status = models.CharField(
        max_length=32,
        choices=VerificationStatus.choices,
        default=VerificationStatus.ILLUSTRATIVE,
    )
    last_verified_at = models.DateField(default=timezone.localdate)
    affiliation_disclaimer = models.TextField(
        default=(
            "Illustrative placement simulation based on publicly available hiring patterns. "
            "InterviewX AI is not officially affiliated with this company."
        )
    )
    allow_fail_continuation = models.BooleanField(default=False)

    class Meta:
        db_table = "placement_recruitment_templates"
        ordering = ["-is_active", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["company", "role", "version"],
                name="placement_template_comp_role_ver_uniq",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.company.name} / {self.role.title} v{self.version}"


class RecruitmentRoundTemplate(TimeStampedModel):
    """Template definition of a single round within a CompanyRecruitmentTemplate."""

    class RoundType(models.TextChoices):
        APTITUDE = "aptitude", "Aptitude Assessment"
        TECHNICAL_TEST = "technical_test", "Technical Assessment"
        CODING = "coding", "Coding Assessment"
        TECHNICAL_INTERVIEW = "technical_interview", "Technical Interview"
        MANAGERIAL_INTERVIEW = "managerial_interview", "Managerial Interview"
        HR_INTERVIEW = "hr_interview", "HR Interview"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    template = models.ForeignKey(
        CompanyRecruitmentTemplate,
        on_delete=models.CASCADE,
        related_name="round_templates",
        db_index=True,
    )
    round_number = models.PositiveIntegerField()
    name = models.CharField(max_length=120)
    round_type = models.CharField(max_length=32, choices=RoundType.choices)
    interview_type = models.CharField(max_length=20, blank=True, default="")
    persona = models.CharField(max_length=32, blank=True, default="")
    difficulty = models.CharField(max_length=16, default="medium")
    duration_minutes = models.PositiveIntegerField(default=20)
    question_count = models.PositiveIntegerField(default=10)
    max_marks = models.FloatField(default=100.0)
    passing_percentage = models.FloatField(default=60.0)
    section_thresholds = models.JSONField(default=dict)
    negative_marking_ratio = models.FloatField(default=0.0)
    topics = models.JSONField(default=list)
    question_distribution = models.JSONField(default=dict)
    day_offset = models.PositiveIntegerField(default=0)
    result_delay_minutes = models.PositiveIntegerField(default=0)
    preparation_guidance = models.TextField(blank=True, default="")

    class Meta:
        db_table = "placement_round_templates"
        ordering = ["round_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["template", "round_number"],
                name="placement_round_tpl_num_uniq",
            ),
        ]

    def __str__(self) -> str:
        return f"R{self.round_number}: {self.name} ({self.round_type})"


class PlacementDrive(TimeStampedModel):
    """Candidate-owned placement simulation drive anchored to a frozen template snapshot."""

    class ScheduleMode(models.TextChoices):
        ACCELERATED = "accelerated_practice", "Accelerated Practice"
        MULTI_DAY = "multi_day_simulation", "Multi-Day Simulation"
        CUSTOM = "custom_schedule", "Custom Schedule"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SCHEDULED = "scheduled", "Scheduled"
        REGISTRATION_OPEN = "registration_open", "Registration Open"
        REGISTERED = "registered", "Registered"
        READY = "ready", "Ready"
        IN_PROGRESS = "in_progress", "In Progress"
        COMPLETED = "completed", "Completed"
        REJECTED = "rejected", "Rejected"
        CANCELLED = "cancelled", "Cancelled"

    class EligibilityStatus(models.TextChoices):
        ELIGIBLE = "eligible", "Eligible"
        INELIGIBLE = "ineligible", "Ineligible (Practice Mode)"
        UNKNOWN = "unknown", "Eligibility Incomplete"

    class FinalOutcome(models.TextChoices):
        PENDING = "pending", "Pending"
        IN_PROGRESS = "in_progress", "In Progress"
        AWAITING_RESULTS = "awaiting_results", "Awaiting Results"
        SIMULATED_SELECTION = "simulated_selection", "Simulated Selection"
        NOT_SELECTED = "not_selected", "Not Selected"
        WITHDRAWN = "withdrawn", "Withdrawn"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="placement_drives",
        db_index=True,
    )
    company = models.ForeignKey(
        Company, on_delete=models.PROTECT, related_name="drives"
    )
    role = models.ForeignKey(
        CompanyRole, on_delete=models.PROTECT, related_name="drives"
    )
    template = models.ForeignKey(
        CompanyRecruitmentTemplate, on_delete=models.PROTECT, related_name="drives"
    )
    resume = models.ForeignKey(
        "resumes.Resume",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="placement_drives",
    )

    template_version = models.CharField(max_length=32)
    template_snapshot = models.JSONField(default=dict)
    schedule_mode = models.CharField(
        max_length=32, choices=ScheduleMode.choices, default=ScheduleMode.ACCELERATED
    )
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.READY, db_index=True
    )
    current_round_number = models.PositiveIntegerField(default=0)
    allow_duplicate_active = models.BooleanField(default=False)

    eligibility_status = models.CharField(
        max_length=20,
        choices=EligibilityStatus.choices,
        default=EligibilityStatus.UNKNOWN,
    )
    eligibility_details = models.JSONField(default=dict)
    candidate_eligibility_input = models.JSONField(default=dict)

    user_timezone = models.CharField(max_length=64, default="UTC")
    simulated_clock_offset_minutes = models.IntegerField(default=0)
    final_outcome = models.CharField(
        max_length=32, choices=FinalOutcome.choices, default=FinalOutcome.PENDING
    )

    registered_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "placement_drives"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "status", "-created_at"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "company", "role"],
                condition=models.Q(
                    status__in=[
                        "draft",
                        "scheduled",
                        "registration_open",
                        "registered",
                        "ready",
                        "in_progress",
                    ],
                    allow_duplicate_active=False,
                ),
                name="placement_drive_active_uniq",
            ),
        ]

    def effective_now(self):
        return timezone.now() + timezone.timedelta(
            minutes=self.simulated_clock_offset_minutes
        )

    def __str__(self) -> str:
        return f"{self.company.name} — {self.role.title} ({self.status})"


class PlacementRegistration(TimeStampedModel):
    """Explicit registration confirmation for a PlacementDrive simulation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    drive = models.OneToOneField(
        PlacementDrive, on_delete=models.CASCADE, related_name="registration"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="placement_registrations",
    )
    registered_at = models.DateTimeField(default=timezone.now)
    eligibility_snapshot = models.JSONField(default=dict)
    accepted_simulation_terms = models.BooleanField(default=True)

    class Meta:
        db_table = "placement_registrations"


class PlacementRound(TimeStampedModel):
    """Concrete round instance within a candidate's PlacementDrive."""

    class Status(models.TextChoices):
        LOCKED = "locked", "Locked"
        UPCOMING = "upcoming", "Upcoming"
        IN_PROGRESS = "in_progress", "In Progress"
        SUBMITTED = "submitted", "Submitted"
        RESULT_PENDING = "result_pending", "Result Pending"
        QUALIFIED = "qualified", "Qualified"
        NOT_QUALIFIED = "not_qualified", "Not Qualified"
        NEEDS_REVIEW = "needs_review", "Needs Review"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    drive = models.ForeignKey(
        PlacementDrive, on_delete=models.CASCADE, related_name="rounds", db_index=True
    )
    round_template = models.ForeignKey(
        RecruitmentRoundTemplate,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="drive_rounds",
    )
    round_number = models.PositiveIntegerField()
    name = models.CharField(max_length=120)
    round_type = models.CharField(
        max_length=32, choices=RecruitmentRoundTemplate.RoundType.choices
    )
    topics = models.JSONField(default=list)
    difficulty = models.CharField(max_length=16, default="medium")
    duration_minutes = models.PositiveIntegerField(default=20)
    question_count = models.PositiveIntegerField(default=10)
    max_marks = models.FloatField(default=100.0)
    passing_percentage = models.FloatField(default=60.0)
    section_thresholds = models.JSONField(default=dict)
    negative_marking_ratio = models.FloatField(default=0.0)
    preparation_guidance = models.TextField(blank=True, default="")

    configuration_snapshot = models.JSONField(default=dict)
    scheduled_start_at = models.DateTimeField(null=True, blank=True)
    scheduled_end_at = models.DateTimeField(null=True, blank=True)
    result_release_at = models.DateTimeField(null=True, blank=True)

    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.LOCKED, db_index=True
    )
    interview_session = models.OneToOneField(
        "interviews.InterviewSession",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="placement_round",
    )
    started_at = models.DateTimeField(null=True, blank=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "placement_rounds"
        ordering = ["round_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["drive", "round_number"],
                name="placement_round_drive_num_uniq",
            ),
        ]

    def __str__(self) -> str:
        return f"Drive {self.drive_id} R{self.round_number}: {self.name} ({self.status})"


class AssessmentQuestion(TimeStampedModel):
    """Reusable original practice question bank for aptitude, technical, and coding rounds."""

    class AssessmentKind(models.TextChoices):
        APTITUDE = "aptitude", "Aptitude"
        TECHNICAL = "technical", "Technical"
        CODING = "coding", "Coding"

    class QuestionFormat(models.TextChoices):
        MCQ = "mcq", "Multiple Choice"
        MULTIPLE_SELECT = "multiple_select", "Multiple Select"
        NUMERICAL = "numerical", "Numerical Answer"
        SHORT_ANSWER = "short_answer", "Short Answer"
        CODE_OUTPUT = "code_output", "Code Output Prediction"
        SQL_QUERY = "sql_query", "SQL Query Writing"
        CONCEPTUAL = "conceptual", "Conceptual"
        CODING_PROBLEM = "coding_problem", "Coding Problem"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    assessment_kind = models.CharField(
        max_length=20, choices=AssessmentKind.choices, db_index=True
    )
    question_format = models.CharField(
        max_length=24, choices=QuestionFormat.choices, default=QuestionFormat.MCQ
    )
    category = models.CharField(max_length=64, db_index=True)
    subject = models.CharField(max_length=64, blank=True, default="")
    topic = models.CharField(max_length=120, blank=True, default="")
    difficulty = models.CharField(max_length=16, default="medium", db_index=True)
    role_tags = models.JSONField(default=list)
    marks = models.FloatField(default=1.0)

    prompt = models.TextField()
    code_snippet = models.TextField(blank=True, default="")
    options = models.JSONField(default=list)
    correct_answer = models.JSONField(default=dict)
    explanation = models.TextField(blank=True, default="")
    coding_spec = models.JSONField(default=dict)

    is_active = models.BooleanField(default=True, db_index=True)
    is_generated = models.BooleanField(default=False)

    class Meta:
        db_table = "placement_assessment_questions"
        ordering = ["assessment_kind", "category", "difficulty"]

    def __str__(self) -> str:
        return f"[{self.assessment_kind}/{self.category}/{self.difficulty}] {self.prompt[:60]}"


class AssessmentAttempt(TimeStampedModel):
    """Server-timed assessment instance tied 1:1 to an aptitude, technical, or coding round."""

    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "In Progress"
        SUBMITTED = "submitted", "Submitted"
        EXPIRED = "expired", "Expired"
        EVALUATED = "evaluated", "Evaluated"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    placement_round = models.OneToOneField(
        PlacementRound, on_delete=models.CASCADE, related_name="assessment_attempt"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="placement_attempts",
        db_index=True,
    )
    question_ids = models.JSONField(default=list)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.IN_PROGRESS, db_index=True
    )
    started_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    is_auto_submitted = models.BooleanField(default=False)
    submission_id = models.CharField(max_length=64, blank=True, default="", db_index=True)

    class Meta:
        db_table = "placement_assessment_attempts"


class AssessmentAnswer(TimeStampedModel):
    """Candidate's persisted answer for a single question inside an AssessmentAttempt."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    attempt = models.ForeignKey(
        AssessmentAttempt, on_delete=models.CASCADE, related_name="answers", db_index=True
    )
    question = models.ForeignKey(
        AssessmentQuestion, on_delete=models.CASCADE, related_name="submitted_answers"
    )
    question_order = models.PositiveIntegerField(default=1)
    selected_answer = models.JSONField(default=dict)
    is_marked_for_review = models.BooleanField(default=False)
    is_correct = models.BooleanField(null=True, blank=True)
    marks_awarded = models.FloatField(default=0.0)
    ai_feedback = models.TextField(blank=True, default="")
    answered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "placement_assessment_answers"
        ordering = ["question_order"]
        constraints = [
            models.UniqueConstraint(
                fields=["attempt", "question"],
                name="placement_answer_attempt_question_uniq",
            ),
        ]


class CodingSubmission(TimeStampedModel):
    """Candidate code submission record; never fakes sandbox execution when unavailable."""

    class ExecutionStatus(models.TextChoices):
        EXECUTION_UNAVAILABLE = "execution_unavailable", "Sandbox Execution Unavailable"
        SANDBOX_ERROR = "sandbox_error", "Sandbox Error"
        ACCEPTED = "accepted", "Accepted"
        WRONG_ANSWER = "wrong_answer", "Wrong Answer"
        COMPILATION_ERROR = "compilation_error", "Compilation Error"
        RUNTIME_ERROR = "runtime_error", "Runtime Error"
        TIME_LIMIT_EXCEEDED = "time_limit_exceeded", "Time Limit Exceeded"
        MEMORY_LIMIT_EXCEEDED = "memory_limit_exceeded", "Memory Limit Exceeded"
        PASSED = "passed", "Passed"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    placement_round = models.ForeignKey(
        PlacementRound,
        on_delete=models.CASCADE,
        related_name="coding_submissions",
        db_index=True,
    )
    question = models.ForeignKey(
        AssessmentQuestion, on_delete=models.CASCADE, related_name="coding_submissions"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="coding_submissions",
    )
    language = models.CharField(max_length=32, default="python")
    source_code = models.TextField()
    execution_status = models.CharField(
        max_length=32,
        choices=ExecutionStatus.choices,
        default=ExecutionStatus.EXECUTION_UNAVAILABLE,
    )
    execution_message = models.TextField(blank=True, default="")
    test_results = models.JSONField(default=list)
    submitted_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "placement_coding_submissions"
        ordering = ["-submitted_at"]


class PlacementRoundResult(TimeStampedModel):
    """Backend-computed round score and qualification verdict with timed announcement."""

    class EvaluationSource(models.TextChoices):
        OBJECTIVE_GRADER = "objective_grader", "Objective Deterministic Grader"
        AI_SUBJECTIVE_GRADER = "ai_subjective_grader", "Objective + AI Subjective Grader"
        PHASE5_EVALUATION = "phase5_evaluation", "Phase 5 Interview Evaluation"
        CODING_UNAVAILABLE = "coding_unavailable", "Coding Sandbox Unavailable"
        ADMIN_REVIEW = "admin_review", "Admin Review"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    placement_round = models.OneToOneField(
        PlacementRound, on_delete=models.CASCADE, related_name="round_result"
    )
    drive = models.ForeignKey(
        PlacementDrive, on_delete=models.CASCADE, related_name="round_results"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="placement_round_results",
    )

    score = models.FloatField(null=True, blank=True)
    max_marks = models.FloatField(default=100.0)
    percentage = models.FloatField(null=True, blank=True)
    section_scores = models.JSONField(default=dict)
    correct_count = models.PositiveIntegerField(default=0)
    incorrect_count = models.PositiveIntegerField(default=0)
    unanswered_count = models.PositiveIntegerField(default=0)
    negative_marks_deducted = models.FloatField(default=0.0)

    qualified = models.BooleanField(null=True, blank=True)
    feedback = models.TextField(blank=True, default="")
    weak_topics = models.JSONField(default=list)
    strong_topics = models.JSONField(default=list)
    evaluation_source = models.CharField(
        max_length=32,
        choices=EvaluationSource.choices,
        default=EvaluationSource.OBJECTIVE_GRADER,
    )
    needs_admin_review = models.BooleanField(default=False)
    admin_review_notes = models.TextField(blank=True, default="")
    announced_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "placement_round_results"

    def is_released_for_drive(self, drive: PlacementDrive) -> bool:
        return drive.effective_now() >= self.announced_at


class PlacementFinalReport(TimeStampedModel):
    """Aggregated final simulation report backed strictly by persisted round results."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    drive = models.OneToOneField(
        PlacementDrive, on_delete=models.CASCADE, related_name="final_report"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="placement_final_reports",
    )
    outcome = models.CharField(
        max_length=32,
        choices=PlacementDrive.FinalOutcome.choices,
        default=PlacementDrive.FinalOutcome.IN_PROGRESS,
    )
    total_rounds = models.PositiveIntegerField(default=0)
    completed_rounds = models.PositiveIntegerField(default=0)
    qualified_rounds = models.PositiveIntegerField(default=0)
    unsuccessful_rounds = models.PositiveIntegerField(default=0)

    overall_percentage = models.FloatField(null=True, blank=True)
    aptitude_score = models.FloatField(null=True, blank=True)
    technical_score = models.FloatField(null=True, blank=True)
    interview_score = models.FloatField(null=True, blank=True)

    round_breakdown = models.JSONField(default=list)
    strengths = models.JSONField(default=list)
    weaknesses = models.JSONField(default=list)
    recommended_study_topics = models.JSONField(default=list)
    preparation_plan = models.JSONField(default=list)
    suggested_next_simulation = models.JSONField(default=dict)
    disclaimer = models.TextField(
        default=(
            "Simulated outcome computed from your practice performance on InterviewX AI. "
            "This is NOT an official recruitment decision from any company."
        )
    )

    class Meta:
        db_table = "placement_final_reports"


class PlacementAuditEvent(TimeStampedModel):
    """Sanitized audit trail for admin catalogue changes, reviews, and round events."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="placement_audit_events",
    )
    drive = models.ForeignKey(
        PlacementDrive,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_events",
    )
    company = models.ForeignKey(
        Company,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_events",
    )
    action = models.CharField(max_length=80, db_index=True)
    details = models.JSONField(default=dict)

    class Meta:
        db_table = "placement_audit_events"
        ordering = ["-created_at"]
