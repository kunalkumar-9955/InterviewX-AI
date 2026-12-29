import asyncio
import base64
import struct
from unittest.mock import patch
import uuid

from channels.db import database_sync_to_async
from channels.testing import WebsocketCommunicator
from django.db import connections
from django.test import override_settings
from django.urls import reverse
import pytest
from rest_framework import status
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.interviews.models import InterviewSession
from apps.resumes.services.ai_provider import BaseAIProvider, validate_json_against_schema
from apps.users.models import User
from apps.voice.models import AudioSession, TranscriptSegment, VoiceEvent
from apps.voice.providers.browser_stt_adapter import BrowserSTTAdapter
from apps.voice.providers.disabled_provider import DisabledSTTProvider, DisabledTTSProvider
from apps.voice.providers.local_stt import LocalVoskSTTProvider
from apps.voice.providers.local_whisper import LocalWhisperSTTProvider
from apps.voice.providers.local_tts import EdgeTTSProvider, LocalSapiTTSProvider
from apps.voice.routing import websocket_urlpatterns
from apps.voice.services.base_audio_processor import AudioValidationError, PCM16AudioProcessor
from apps.voice.services.base_stt import STTProviderUnavailableError
from apps.voice.services.base_tts import TTSProviderUnavailableError, TTSResult, TTSWordBoundary
from apps.voice.services.stt_factory import STTProviderFactory
from apps.voice.services.transcript_service import get_session_transcripts, record_transcript_segment
from apps.voice.services.tts_factory import TTSProviderFactory
from channels.routing import URLRouter


class _MockVoiceInterviewAIProvider(BaseAIProvider):
    provider_name = "mock-ollama"
    model_name = "qwen3:4b"

    def is_available(self) -> tuple[bool, str]:
        return True, "Available"

    def analyze_resume(self, sanitized_payload: dict) -> dict:
        return {}

    def chat_json(self, system_prompt: str, user_prompt: str, json_schema: dict, temperature: float = 0.2) -> dict:
        if "spoken_greeting" in json_schema.get("required", []):
            return {
                "spoken_greeting": "Hello candidate, welcome to the voice interview.",
                "question_text": "Can you describe how you handled concurrency in your PostgreSQL project?",
                "question_type": "technical",
                "topic": "PostgreSQL concurrency",
                "stage": "technical",
            }
        if "overall_summary" in json_schema.get("required", []):
            return {
                "overall_summary": "Candidate explained row locking clearly.",
                "strengths": ["Clear explanation of select_for_update"],
                "areas_for_improvement": ["Discuss deadlock retry strategies"],
                "technical_depth_summary": "Solid database fundamentals.",
                "communication_summary": "Concise spoken answers.",
                "recommended_next_topics": ["Database isolation levels"],
                "evidence_highlights": ["Used atomic transactions with row locks"],
            }
        return {
            "response_type": "acknowledge",
            "spoken_response": "Thank you, row-level locking is a practical safeguard.",
            "next_question": "What isolation level would you choose for ledger writes?",
            "next_question_type": "follow_up",
            "next_topic": "PostgreSQL isolation",
            "difficulty_adjustment": "maintain",
            "internal_assessment": {
                "relevance": "high",
                "technical_accuracy": "accurate",
                "depth": "adequate",
                "communication_clarity": "strong",
                "notes": "Correctly used select_for_update.",
            },
            "evidence": ["Mentioned select_for_update and atomic blocks"],
            "conversation_state": {
                "covered_topic": "PostgreSQL concurrency",
                "next_stage": "technical",
                "summary_update": "Discussed PostgreSQL concurrency; moving to isolation levels.",
                "should_wrap_up": False,
            },
        }


def _ws_application():
    return URLRouter(websocket_urlpatterns)


@pytest.mark.django_db
class TestVoiceProvidersAndModels:
    def test_audio_processor_validation_and_silence(self):
        proc = PCM16AudioProcessor(max_chunk_bytes=1024, silence_rms_threshold=0.02)
        with pytest.raises(AudioValidationError):
            proc.inspect_pcm16(b"")
        with pytest.raises(AudioValidationError):
            proc.inspect_pcm16(b"123")
        with pytest.raises(AudioValidationError):
            proc.inspect_pcm16(b"\x00" * 2048)

        silence = struct.pack("<160h", *([0] * 160))
        stats_silent = proc.inspect_pcm16(silence, sample_rate=16000)
        assert stats_silent.is_silence is True
        assert stats_silent.duration_ms == 10

        loud = struct.pack("<160h", *([12000] * 160))
        stats_loud = proc.inspect_pcm16(loud, sample_rate=16000)
        assert stats_loud.is_silence is False
        assert stats_loud.rms_level > 0.3

    def test_stt_adapters_and_unavailable_handling(self):
        browser = BrowserSTTAdapter()
        ok, _ = browser.is_available()
        assert ok is True
        res = browser.accept_client_transcript(
            text="I   implemented   PostgreSQL\x00   indexes", is_final=True
        )
        assert res.text == "I implemented PostgreSQL indexes"
        assert res.is_final is True

        missing_vosk = LocalVoskSTTProvider(model_path="Z:/nonexistent_vosk_model")
        avail, _ = missing_vosk.is_available()
        assert avail is False
        with pytest.raises(STTProviderUnavailableError):
            missing_vosk.create_stream_session()

        disabled = DisabledSTTProvider()
        assert disabled.is_available()[0] is False
        with pytest.raises(STTProviderUnavailableError):
            disabled.transcribe_pcm16(b"\x00\x00")

        # Real Vosk model test if present on host
        real_vosk = LocalVoskSTTProvider()
        real_ok, _ = real_vosk.is_available()
        if real_ok:
            sapi = LocalSapiTTSProvider()
            if sapi.is_available()[0]:
                wav_res = asyncio.run(
                    sapi.synthesize("I used Python and Django for backend APIs.")
                )
                assert wav_res.audio_bytes[:4] == b"RIFF"
                assert len(wav_res.word_boundaries) >= 5

        # Local Whisper STT adapter validation + silence suppression + unavailable handling
        missing_whisper = LocalWhisperSTTProvider(
            model_name="small.en", models_dir="Z:/nonexistent_whisper_dir"
        )
        assert missing_whisper.is_available()[0] is False
        with pytest.raises(STTProviderUnavailableError):
            missing_whisper.create_stream_session()

        stt_status = STTProviderFactory.get_status()
        assert "local_whisper" in stt_status["providers"]
        assert stt_status["providers"]["browser_web_speech"]["is_external"] is True
        assert stt_status["providers"]["local_whisper"]["is_external"] is False

        real_whisper = LocalWhisperSTTProvider()
        if real_whisper.is_available()[0]:
            silent_pcm = struct.pack("<16000h", *([0] * 16000))
            silent_out = real_whisper.transcribe_pcm16(silent_pcm, sample_rate=16000)
            assert silent_out.text == ""

    def test_tts_provider_fallback_and_disabled(self):
        disabled = DisabledTTSProvider()
        with pytest.raises(TTSProviderUnavailableError):
            asyncio.run(disabled.synthesize("hello"))

        fake_result = TTSResult(
            audio_bytes=b"RIFF\x00\x00\x00\x00WAVEfmt ",
            mime_type="audio/wav",
            voice="Microsoft David Desktop",
            provider="local_sapi",
            latency_ms=12,
            word_boundaries=[TTSWordBoundary(text="Hello", offset_ms=0, duration_ms=200)],
        )
        with (
            patch.object(EdgeTTSProvider, "synthesize", side_effect=TTSProviderUnavailableError("offline")),
            patch.object(LocalSapiTTSProvider, "synthesize", return_value=fake_result),
            override_settings(VOICE_TTS_PROVIDER="edge_tts", VOICE_TTS_FALLBACK_PROVIDER="local_sapi"),
        ):
            out = asyncio.run(TTSProviderFactory.synthesize_with_fallback("Hello candidate"))
            assert out.provider == "local_sapi"
            assert out.mime_type == "audio/wav"

    def test_transcript_deduplication_and_rest_endpoints(self):
        owner = User.objects.create_user(
            email="voice.owner@example.com", password="StrongPassword123!", full_name="Voice Owner"
        )
        other = User.objects.create_user(
            email="voice.other@example.com", password="StrongPassword123!", full_name="Other User"
        )
        session = InterviewSession.objects.create(
            user=owner,
            interview_type="technical",
            persona="technical_interviewer",
            target_role="Backend Engineer",
            experience_level="mid",
        )

        s1 = record_transcript_segment(
            session=session,
            speaker=TranscriptSegment.Speaker.CANDIDATE,
            text="Partial text",
            segment_type=TranscriptSegment.SegmentType.ANSWER,
            is_final=False,
            sequence_number=1,
            client_event_id="evt-1",
        )
        s2 = record_transcript_segment(
            session=session,
            speaker=TranscriptSegment.Speaker.CANDIDATE,
            text="Partial text duplicate",
            segment_type=TranscriptSegment.SegmentType.ANSWER,
            is_final=False,
            sequence_number=2,
            client_event_id="evt-1",
        )
        assert s1 is not None and s2 is not None and s1.id == s2.id
        assert len(get_session_transcripts(session)) == 1

        api = APIClient()
        assert api.get(reverse("voice-health")).status_code == status.HTTP_401_UNAUTHORIZED

        api.force_authenticate(user=other)
        forbidden = api.get(reverse("voice-session-transcripts", kwargs={"session_id": session.id}))
        assert forbidden.status_code == status.HTTP_404_NOT_FOUND

        api.force_authenticate(user=owner)
        ok_res = api.get(reverse("voice-session-transcripts", kwargs={"session_id": session.id}))
        assert ok_res.status_code == status.HTTP_200_OK
        assert len(ok_res.data["data"]["transcript_segments"]) == 1

        fake_tts = TTSResult(
            audio_bytes=b"ID3testaudio",
            mime_type="audio/mpeg",
            voice="en-US-GuyNeural",
            provider="edge_tts",
            latency_ms=15,
            word_boundaries=[TTSWordBoundary(text="Hello", offset_ms=0, duration_ms=150)],
        )
        with patch("apps.voice.views.TTSProviderFactory.synthesize_with_fallback", return_value=fake_tts):
            tts_res = api.post(
                reverse("voice-tts"),
                {"session_id": str(session.id), "text": "Hello candidate"},
                format="json",
            )
            assert tts_res.status_code == status.HTTP_200_OK
            assert tts_res.data["data"]["provider"] == "edge_tts"
            assert base64.b64decode(tts_res.data["data"]["audio_base64"]) == b"ID3testaudio"


@pytest.mark.django_db(transaction=True)
class TestVoiceWebSocketLifecycle:
    def test_websocket_auth_and_ownership_rejection(self):
        owner = User.objects.create_user(
            email="ws.owner@example.com", password="StrongPassword123!", full_name="WS Owner"
        )
        other = User.objects.create_user(
            email="ws.other@example.com", password="StrongPassword123!", full_name="WS Other"
        )
        session = InterviewSession.objects.create(
            user=owner,
            interview_type="technical",
            persona="technical_interviewer",
            target_role="Backend Engineer",
            experience_level="entry",
        )
        other_token = str(AccessToken.for_user(other))

        async def _check():
            try:
                app = _ws_application()
                # 1. Invalid token -> error + close 4401
                comm_bad = WebsocketCommunicator(app, f"/ws/interviews/{session.id}/")
                connected, _ = await comm_bad.connect()
                assert connected is True
                await comm_bad.send_json_to({"type": "auth", "token": "not-a-valid-jwt"})
                err = await comm_bad.receive_json_from()
                assert err["type"] == "interview.error"
                assert err["code"] == "auth_failed"
                await comm_bad.disconnect()

                # 2. Other user valid token -> close 4403
                comm_other = WebsocketCommunicator(app, f"/ws/interviews/{session.id}/")
                await comm_other.connect()
                await comm_other.send_json_to({"type": "auth", "token": other_token})
                err2 = await comm_other.receive_json_from()
                assert err2["type"] == "interview.error"
                assert err2["code"] == "forbidden"
                await comm_other.disconnect()
            finally:
                await database_sync_to_async(connections.close_all)()

        asyncio.run(_check())
        connections.close_all()

    def test_full_websocket_voice_turn_sync_and_reconnect(self):
        owner = User.objects.create_user(
            email="ws.flow@example.com", password="StrongPassword123!", full_name="WS Flow"
        )
        session = InterviewSession.objects.create(
            user=owner,
            interview_type="technical",
            persona="technical_interviewer",
            target_role="Backend Engineer",
            experience_level="mid",
            duration_minutes=10,
            max_questions=4,
            focus_topics=["PostgreSQL"],
        )
        token = str(AccessToken.for_user(owner))

        fake_tts = TTSResult(
            audio_bytes=b"ID3" + (b"\x01" * 1024),
            mime_type="audio/mpeg",
            voice="en-US-GuyNeural",
            provider="edge_tts",
            latency_ms=10,
            word_boundaries=[
                TTSWordBoundary(text="Hello", offset_ms=0, duration_ms=150),
                TTSWordBoundary(text="candidate,", offset_ms=160, duration_ms=200),
            ],
        )

        async def _recv_until(comm: WebsocketCommunicator, target_type: str) -> list[dict]:
            seen = []
            for _ in range(30):
                msg = await comm.receive_json_from(timeout=5)
                seen.append(msg)
                if msg["type"] == target_type:
                    return seen
            raise AssertionError(f"Did not receive {target_type}; saw {[m['type'] for m in seen]}")

        async def _run():
            try:
                app = _ws_application()
                with (
                    patch("apps.interviews.services.question_generator.get_ai_provider", return_value=_MockVoiceInterviewAIProvider()),
                    patch("apps.interviews.services.response_generator.get_ai_provider", return_value=_MockVoiceInterviewAIProvider()),
                    patch("apps.interviews.services.interview_evaluator.get_ai_provider", return_value=_MockVoiceInterviewAIProvider()),
                    patch("apps.voice.consumers.TTSProviderFactory.synthesize_with_fallback", return_value=fake_tts),
                ):
                    comm = WebsocketCommunicator(app, f"/ws/interviews/{session.id}/")
                    connected, _ = await comm.connect()
                    assert connected is True

                    await comm.send_json_to({"type": "auth", "token": token})
                    conn_evt = await comm.receive_json_from(timeout=5)
                    assert conn_evt["type"] == "interview.connected"
                    assert conn_evt["session"]["status"] == "draft"

                    # Start interview -> ai.thinking, interview.started, ai.audio.*, ai.transcript.final
                    await comm.send_json_to({"type": "interview.start"})
                    events = await _recv_until(comm, "ai.transcript.final")
                    event_types = [e["type"] for e in events]
                    assert "ai.thinking" in event_types
                    assert "interview.started" in event_types
                    assert "ai.audio.preparing" in event_types
                    assert "ai.audio.started" in event_types
                    assert "ai.audio.chunk" in event_types
                    assert "ai.audio.completed" in event_types
                    started_evt = next(e for e in events if e["type"] == "interview.started")
                    turn1_id = started_evt["active_turn_id"]
                    assert "internal_assessment" not in str(started_evt)

                    # Candidate partial + duplicate partial/final + stale turn check
                    await comm.send_json_to(
                        {
                            "type": "candidate.transcript.partial",
                            "turn_id": turn1_id,
                            "text": "I used atomic transactions",
                            "client_event_id": "p-1",
                        }
                    )
                    p_evt = await comm.receive_json_from(timeout=5)
                    assert p_evt["type"] == "candidate.transcript.partial"

                    await comm.send_json_to(
                        {
                            "type": "candidate.transcript.partial",
                            "turn_id": turn1_id,
                            "text": "I used atomic transactions",
                            "client_event_id": "p-1",
                        }
                    )
                    await comm.send_json_to(
                        {
                            "type": "candidate.answer.complete",
                            "turn_id": str(uuid.uuid4()),
                            "answer": "stale turn answer",
                            "submission_id": "stale-1",
                        }
                    )
                    stale_err = await comm.receive_json_from(timeout=5)
                    assert stale_err["type"] == "interview.error"
                    assert stale_err["code"] == "stale_turn"

                    await comm.send_json_to(
                        {
                            "type": "candidate.answer.complete",
                            "turn_id": turn1_id,
                            "answer": "I wrapped ledger writes in Django atomic transactions with select_for_update row locks.",
                            "submission_id": "sub-voice-1",
                        }
                    )
                    ans_events = await _recv_until(comm, "ai.transcript.final")
                    ans_types = [e["type"] for e in ans_events]
                    assert "candidate.answer.completed" in ans_types
                    assert "ai.thinking" in ans_types
                    assert "interview.turn.updated" in ans_types
                    assert "ai.audio.completed" in ans_types

                    # Auto-finalize request on silence returns empty=True without hanging when no audio spoken
                    await comm.send_json_to(
                        {
                            "type": "candidate.audio.stopped",
                            "finalize_requested": True,
                        }
                    )
                    empty_final = await comm.receive_json_from(timeout=5)
                    assert empty_final["type"] == "candidate.transcript.final"
                    assert empty_final["empty"] is True
                    assert empty_final["text"] == ""

                    await comm.send_json_to({"type": "interview.pause"})
                    paused_evt = await comm.receive_json_from(timeout=5)
                    assert paused_evt["type"] == "interview.paused"
                    assert paused_evt["session"]["status"] == "paused"

                    await comm.send_json_to({"type": "interview.resume"})
                    resumed_evt = await comm.receive_json_from(timeout=5)
                    assert resumed_evt["type"] == "interview.resumed"
                    assert resumed_evt["session"]["status"] == "active"

                    await comm.disconnect()

                    comm2 = WebsocketCommunicator(app, f"/ws/interviews/{session.id}/")
                    await comm2.connect()
                    await comm2.send_json_to({"type": "auth", "token": token})
                    reconn = await comm2.receive_json_from(timeout=5)
                    assert reconn["type"] == "interview.connected"
                    assert reconn["session"]["status"] == "active"
                    assert len(reconn["transcripts"]) >= 3

                    await comm2.send_json_to(
                        {
                            "type": "fullscreen.exited",
                            "client_timestamp": "2026-12-29T09:15:00Z",
                            "reason": "user_pressed_esc",
                        }
                    )
                    await comm2.send_json_to({"type": "interview.end"})
                    end_evt = await comm2.receive_json_from(timeout=5)
                    assert end_evt["type"] == "interview.completed"
                    assert end_evt["session"]["status"] == "completed"
                    assert end_evt["session"]["evaluation_summary"]["overall_summary"]
                    await comm2.disconnect()
            finally:
                await database_sync_to_async(connections.close_all)()

        asyncio.run(_run())
        connections.close_all()
        assert AudioSession.objects.filter(interview_session=session).count() == 2
        assert VoiceEvent.objects.filter(interview_session=session).count() >= 3
        assert VoiceEvent.objects.filter(
            interview_session=session, event_type="fullscreen.exited"
        ).exists()
