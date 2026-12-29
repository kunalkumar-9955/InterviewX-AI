from rest_framework import serializers

from apps.voice.models import AudioSession, TranscriptSegment, VoiceEvent


class TranscriptSegmentSerializer(serializers.ModelSerializer):
    interview_turn_id = serializers.UUIDField(
        source="interview_turn.id", read_only=True, allow_null=True
    )

    class Meta:
        model = TranscriptSegment
        fields = (
            "id",
            "interview_session",
            "interview_turn_id",
            "speaker",
            "text",
            "timestamp",
            "segment_type",
            "is_final",
            "sequence_number",
            "created_at",
        )
        read_only_fields = fields


class AudioSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AudioSession
        fields = (
            "id",
            "provider",
            "stt_provider",
            "tts_provider",
            "status",
            "started_at",
            "ended_at",
            "configuration_metadata",
        )
        read_only_fields = fields


class VoiceEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = VoiceEvent
        fields = (
            "id",
            "event_type",
            "sequence_number",
            "timestamp",
            "metadata",
        )
        read_only_fields = fields


class TTSRequestSerializer(serializers.Serializer):
    """Validate on-demand TTS synthesis requests."""

    session_id = serializers.UUIDField()
    text = serializers.CharField(max_length=2500, trim_whitespace=True)
    provider = serializers.ChoiceField(
        choices=("edge_tts", "local_sapi"), required=False, allow_null=True, default=None
    )

    def validate_text(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Text for speech synthesis cannot be empty.")
        return cleaned
