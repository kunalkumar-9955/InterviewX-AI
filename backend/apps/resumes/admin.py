from django.contrib import admin

from apps.resumes.models import ExtractedResumeProfile, Resume, ResumeAnalysis


@admin.register(Resume)
class ResumeAdmin(admin.ModelAdmin):
    list_display = (
        "original_filename",
        "user",
        "file_type",
        "file_size",
        "processing_status",
        "requires_ocr",
        "created_at",
    )
    list_filter = ("file_type", "processing_status", "requires_ocr")
    search_fields = ("original_filename", "user__email", "user__full_name")
    readonly_fields = (
        "id",
        "file_sha256",
        "page_count",
        "processed_at",
        "created_at",
        "updated_at",
    )


@admin.register(ExtractedResumeProfile)
class ExtractedResumeProfileAdmin(admin.ModelAdmin):
    list_display = ("resume", "is_user_edited", "updated_at")
    readonly_fields = ("id", "created_at", "updated_at")


@admin.register(ResumeAnalysis)
class ResumeAnalysisAdmin(admin.ModelAdmin):
    list_display = ("resume", "status", "provider_name", "model_name", "analyzed_at")
    list_filter = ("status", "provider_name")
    readonly_fields = ("id", "analyzed_at", "created_at", "updated_at")
