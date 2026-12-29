from django.contrib import admin

from apps.evaluations.models import ImprovementPlan, InterviewEvaluation, QuestionEvaluation


@admin.register(InterviewEvaluation)
class InterviewEvaluationAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "interview_session",
        "user",
        "status",
        "overall_score",
        "rubric_version",
        "completed_at",
    )
    list_filter = ("status", "rubric_version", "evaluator_provider")
    search_fields = ("interview_session__target_role", "user__email")
    readonly_fields = ("id", "created_at", "updated_at", "completed_at")


@admin.register(QuestionEvaluation)
class QuestionEvaluationAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "evaluation",
        "turn_number",
        "question_type",
        "answer_status",
        "overall_question_score",
        "is_uncertain",
    )
    list_filter = ("answer_status", "question_type", "is_uncertain")
    readonly_fields = ("id", "created_at", "updated_at")


@admin.register(ImprovementPlan)
class ImprovementPlanAdmin(admin.ModelAdmin):
    list_display = ("id", "evaluation", "user", "estimated_total_minutes", "created_at")
    readonly_fields = ("id", "created_at", "updated_at")
