import base64

from asgiref.sync import async_to_sync
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response
from apps.interviews.models import InterviewSession
from apps.voice.permissions import IsVoiceSessionOwner
from apps.voice.serializers import (
    AudioSessionSerializer,
    TranscriptSegmentSerializer,
    TTSRequestSerializer,
    VoiceEventSerializer,
)
from apps.voice.services.base_tts import TTSProviderUnavailableError
from apps.voice.services.stt_factory import STTProviderFactory
from apps.voice.services.transcript_service import get_session_transcripts
from apps.voice.services.tts_factory import TTSProviderFactory


class VoiceTTSThrottle(UserRateThrottle):
    scope = "interview_tts"

    def get_rate(self):
        from rest_framework.settings import api_settings

        return api_settings.DEFAULT_THROTTLE_RATES.get(self.scope, "60/minute")


class VoiceHealthView(APIView):
    """Report configured STT and TTS provider readiness."""

    permission_classes = (IsAuthenticated,)

    def get(self, request: Request):
        return success_response(
            data={
                "stt": STTProviderFactory.get_status(),
                "tts": TTSProviderFactory.get_status(),
            },
            message="Voice provider status retrieved.",
            status_code=status.HTTP_200_OK,
        )


class VoiceSynthesizeView(APIView):
    """Synthesize natural English speech for an owned interview session."""

    permission_classes = (IsAuthenticated, IsVoiceSessionOwner)
    throttle_classes = (VoiceTTSThrottle,)

    @extend_schema(request=TTSRequestSerializer)
    def post(self, request: Request):
        serializer = TTSRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        v = serializer.validated_data

        session = get_object_or_404(
            InterviewSession, id=v["session_id"], user=request.user
        )
        self.check_object_permissions(request, session)

        try:
            tts_result = async_to_sync(TTSProviderFactory.synthesize_with_fallback)(
                v["text"],
                persona=session.persona,
                provider_override=v.get("provider"),
            )
        except TTSProviderUnavailableError as exc:
            return error_response(
                message=str(exc),
                errors={"tts": [str(exc)]},
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={
                "audio_base64": base64.b64encode(tts_result.audio_bytes).decode("ascii"),
                "mime_type": tts_result.mime_type,
                "provider": tts_result.provider,
                "voice": tts_result.voice,
                "latency_ms": tts_result.latency_ms,
                "word_boundaries": [
                    {
                        "text": wb.text,
                        "offset_ms": wb.offset_ms,
                        "duration_ms": wb.duration_ms,
                    }
                    for wb in tts_result.word_boundaries
                ],
            },
            message="Speech synthesized successfully.",
            status_code=status.HTTP_200_OK,
        )


class VoiceSessionTranscriptsView(APIView):
    """Retrieve persisted transcript segments and audio session metadata for an owned session."""

    permission_classes = (IsAuthenticated, IsVoiceSessionOwner)

    def get(self, request: Request, session_id):
        session = get_object_or_404(
            InterviewSession, id=session_id, user=request.user
        )
        self.check_object_permissions(request, session)

        segments = get_session_transcripts(session)
        audio_sessions = session.audio_sessions.all()[:10]
        events = session.voice_events.all()[:50]

        return success_response(
            data={
                "session_id": str(session.id),
                "transcript_segments": TranscriptSegmentSerializer(segments, many=True).data,
                "audio_sessions": AudioSessionSerializer(audio_sessions, many=True).data,
                "recent_events": VoiceEventSerializer(events, many=True).data,
            },
            message="Voice session transcripts retrieved.",
            status_code=status.HTTP_200_OK,
        )
