from django.contrib import admin

from apps.interviews.models import InterviewSession, InterviewTurn


class InterviewTurnInline(admin.TabularInline):
    model = InterviewTurn
    extra = 0
    readonly_fields = (
        "turn_number",
        "question_type",
        "topic",
        "difficulty",
        "response_type",
        "answered_at",
        "latency_ms",
    )


@admin.register(InterviewSession)
class InterviewSessionAdmin(admin.ModelAdmin):
    list_display = (
        "target_role",
        "user",
        "interview_type",
        "persona",
        "status",
        "question_count",
        "max_questions",
        "created_at",
    )
    list_filter = ("status", "interview_type", "persona", "experience_level")
    search_fields = ("target_role", "user__email", "user__full_name")
    readonly_fields = ("id", "started_at", "paused_at", "ended_at", "created_at", "updated_at")
    inlines = (InterviewTurnInline,)


@admin.register(InterviewTurn)
class InterviewTurnAdmin(admin.ModelAdmin):
    list_display = ("session", "turn_number", "question_type", "topic", "response_type", "latency_ms")
    list_filter = ("question_type", "response_type", "difficulty")
    readonly_fields = ("id", "created_at", "updated_at")
