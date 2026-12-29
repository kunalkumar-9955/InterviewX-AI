from django.contrib import admin

from apps.voice.models import AudioSession, TranscriptSegment, VoiceEvent


@admin.register(TranscriptSegment)
class TranscriptSegmentAdmin(admin.ModelAdmin):
    list_display = ("id", "interview_session", "speaker", "segment_type", "is_final", "sequence_number", "timestamp")
    list_filter = ("speaker", "segment_type", "is_final")


@admin.register(AudioSession)
class AudioSessionAdmin(admin.ModelAdmin):
    list_display = ("id", "interview_session", "stt_provider", "tts_provider", "status", "started_at", "ended_at")
    list_filter = ("status", "stt_provider", "tts_provider")


@admin.register(VoiceEvent)
class VoiceEventAdmin(admin.ModelAdmin):
    list_display = ("id", "interview_session", "event_type", "sequence_number", "timestamp")
    list_filter = ("event_type",)
