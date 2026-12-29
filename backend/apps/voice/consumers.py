import asyncio
import base64
import json
import uuid

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder
from django.utils import timezone

from apps.interviews.models import InterviewSession, InterviewTurn
from apps.interviews.serializers import InterviewSessionDetailSerializer
from apps.interviews.services.conversation_orchestrator import (
    DuplicateSubmissionError,
    RecoverableTurnAIError,
    TurnInProgressError,
    end_interview_session,
    pause_interview_session,
    resume_interview_session,
    retry_pending_turn,
    start_interview_session,
    submit_candidate_answer,
)
from apps.interviews.services.conversation_state import InvalidStateTransitionError
from apps.voice.models import AudioSession, TranscriptSegment
from apps.voice.permissions import authenticate_jwt_user, get_owned_interview_session
from apps.voice.providers.browser_stt_adapter import BrowserSTTAdapter, normalize_transcript_text
from apps.voice.serializers import TranscriptSegmentSerializer
from apps.voice.services.audio_session_service import (
    start_or_resume_audio_session,
    update_audio_session_status,
)
from apps.voice.services.base_audio_processor import AudioValidationError, PCM16AudioProcessor
from apps.voice.services.base_stt import STTProviderUnavailableError
from apps.voice.services.base_tts import TTSProviderUnavailableError
from apps.voice.services.stt_factory import STTProviderFactory
from apps.voice.services.transcript_service import get_session_transcripts, record_transcript_segment
from apps.voice.services.tts_factory import TTSProviderFactory
from apps.voice.services.voice_event_service import record_voice_event

_AUDIO_CHUNK_BYTES = 24576  # 24 KB binary (~32 KB base64) per WebSocket audio chunk


class InterviewVoiceConsumer(AsyncWebsocketConsumer):
    """Real-time authenticated WebSocket consumer coordinating voice interviews over Phase 3."""

    async def connect(self):
        self.session_id = str(self.scope["url_route"]["kwargs"]["session_id"])
        self.user = None
        self._raw_token = ""
        self.audio_session: AudioSession | None = None
        self.seq = 0
        self.stt_session = None
        self._stt_seg_seq = 0
        self.stt_provider_name = getattr(settings, "VOICE_STT_PROVIDER", "local_whisper")
        self.tts_provider_name = getattr(settings, "VOICE_TTS_PROVIDER", "edge_tts")
        self._active_turn_id: str | None = None
        self._seen_event_ids: set[str] = set()
        self._browser_stt = BrowserSTTAdapter()
        self._audio_processor = PCM16AudioProcessor(
            max_chunk_bytes=getattr(settings, "VOICE_MAX_AUDIO_CHUNK_BYTES", 65536)
        )
        self._ai_task: asyncio.Task | None = None
        self._tts_task: asyncio.Task | None = None
        self._closed = False
        self._warmup_task: asyncio.Task | None = None
        self._auth_timeout_task: asyncio.Task | None = asyncio.create_task(self._enforce_auth_timeout())
        await self.accept()

    async def disconnect(self, close_code):
        self._closed = True
        if self._warmup_task and not self._warmup_task.done():
            self._warmup_task.cancel()
        if self._auth_timeout_task and not self._auth_timeout_task.done():
            self._auth_timeout_task.cancel()
        if self._ai_task and not self._ai_task.done():
            self._ai_task.cancel()
        if self._tts_task and not self._tts_task.done():
            self._tts_task.cancel()
        self.stt_session = None
        if self.audio_session is not None:
            try:
                await database_sync_to_async(update_audio_session_status)(
                    self.audio_session, AudioSession.Status.ENDED
                )
            except Exception:
                pass

    async def _enforce_auth_timeout(self):
        try:
            await asyncio.sleep(10)
            if self.user is None:
                await self._send_event(
                    "interview.error",
                    code="auth_timeout",
                    message="WebSocket authentication timed out.",
                    recoverable=False,
                )
                await self.close(code=4401)
        except asyncio.CancelledError:
            return

    def _next_seq(self) -> int:
        self.seq += 1
        return self.seq

    async def _send_event(self, event_type: str, **payload):
        await self.send(
            text_data=json.dumps(
                {
                    "type": event_type,
                    "session_id": self.session_id,
                    "seq": self._next_seq(),
                    "timestamp": timezone.now().isoformat(),
                    **payload,
                },
                cls=DjangoJSONEncoder,
            )
        )

    @database_sync_to_async
    def _serialize_owned_session(self):
        session = get_owned_interview_session(self.user, self.session_id)
        if session is None:
            return None, None, []
        active_turn = session.turns.filter(spoken_response="").order_by("turn_number").first()
        segments = get_session_transcripts(session)
        return (
            InterviewSessionDetailSerializer(session).data,
            str(active_turn.id) if active_turn else None,
            TranscriptSegmentSerializer(segments, many=True).data,
        )

    @database_sync_to_async
    def _get_session_and_turn(self, turn_id: str | None = None):
        session = get_owned_interview_session(self.user, self.session_id)
        if session is None:
            return None, None
        turn = None
        if turn_id:
            turn = session.turns.filter(id=turn_id).first()
        if turn is None:
            turn = session.turns.order_by("-turn_number").first()
        return session, turn

    @database_sync_to_async
    def _open_audio_session(self, stt_name: str, tts_name: str):
        session = get_owned_interview_session(self.user, self.session_id)
        if session is None:
            return None
        audio_session = start_or_resume_audio_session(
            session=session,
            stt_provider=stt_name,
            tts_provider=tts_name,
            metadata={"sample_rate": getattr(settings, "VOICE_AUDIO_SAMPLE_RATE", 16000)},
        )
        record_voice_event(
            session=session,
            event_type="interview.connected",
            sequence_number=self.seq,
            metadata={"stt_provider": stt_name, "tts_provider": tts_name},
        )
        return audio_session

    @database_sync_to_async
    def _persist_transcript(
        self,
        *,
        speaker: str,
        text: str,
        segment_type: str,
        is_final: bool,
        seq_no: int,
        turn_id: str | None = None,
        client_event_id: str = "",
    ):
        session = get_owned_interview_session(self.user, self.session_id)
        if session is None:
            return None
        turn = session.turns.filter(id=turn_id).first() if turn_id else None
        seg = record_transcript_segment(
            session=session,
            speaker=speaker,
            text=text,
            segment_type=segment_type,
            is_final=is_final,
            sequence_number=seq_no,
            turn=turn,
            client_event_id=client_event_id,
        )
        return TranscriptSegmentSerializer(seg).data if seg else None

    @database_sync_to_async
    def _log_voice_event(self, event_type: str, turn_id: str | None = None, metadata: dict | None = None):
        session = get_owned_interview_session(self.user, self.session_id)
        if session is None:
            return
        turn = session.turns.filter(id=turn_id).first() if turn_id else None
        record_voice_event(
            session=session,
            event_type=event_type,
            sequence_number=self.seq,
            turn=turn,
            metadata=metadata or {},
        )

    async def _require_valid_auth(self) -> bool:
        user = await database_sync_to_async(authenticate_jwt_user)(self._raw_token)
        if user is None or (self.user is not None and user.id != self.user.id):
            await self._send_event(
                "interview.error",
                code="token_expired",
                message="Access token expired. Refreshing session...",
                recoverable=True,
            )
            return False
        return True

    async def _stream_ai_speech(
        self,
        *,
        session_persona: str,
        turn_id: str | None,
        text: str,
        segment_type: str,
    ):
        cleaned = normalize_transcript_text(text)
        if not cleaned:
            return

        await self._send_event(
            "ai.audio.preparing",
            turn_id=turn_id,
            segment_type=segment_type,
        )

        try:
            tts_result = await TTSProviderFactory.synthesize_with_fallback(
                cleaned,
                persona=session_persona,
            )
            await self._send_event(
                "ai.audio.started",
                turn_id=turn_id,
                segment_type=segment_type,
                provider=tts_result.provider,
                voice=tts_result.voice,
                mime_type=tts_result.mime_type,
                latency_ms=tts_result.latency_ms,
                full_text=cleaned,
                word_boundaries=[
                    {
                        "text": wb.text,
                        "offset_ms": wb.offset_ms,
                        "duration_ms": wb.duration_ms,
                    }
                    for wb in tts_result.word_boundaries
                ],
            )

            raw_audio = tts_result.audio_bytes
            total_chunks = max(1, (len(raw_audio) + _AUDIO_CHUNK_BYTES - 1) // _AUDIO_CHUNK_BYTES)
            for chunk_index in range(total_chunks):
                start = chunk_index * _AUDIO_CHUNK_BYTES
                chunk_slice = raw_audio[start : start + _AUDIO_CHUNK_BYTES]
                await self._send_event(
                    "ai.audio.chunk",
                    turn_id=turn_id,
                    chunk_index=chunk_index,
                    total_chunks=total_chunks,
                    data_base64=base64.b64encode(chunk_slice).decode("ascii"),
                )

            await self._send_event(
                "ai.audio.completed",
                turn_id=turn_id,
                provider=tts_result.provider,
                voice=tts_result.voice,
            )
        except asyncio.CancelledError:
            await self._send_event("ai.audio.completed", turn_id=turn_id, cancelled=True)
            raise
        except TTSProviderUnavailableError as exc:
            await self._send_event(
                "interview.error",
                code="tts_unavailable",
                message=f"Server TTS unavailable ({exc}). Using text / browser fallback.",
                recoverable=True,
                turn_id=turn_id,
            )

        seg_data = await self._persist_transcript(
            speaker=TranscriptSegment.Speaker.AI,
            text=cleaned,
            segment_type=segment_type,
            is_final=True,
            seq_no=self.seq,
            turn_id=turn_id,
            client_event_id=f"ai-{segment_type}-{turn_id}" if turn_id else "",
        )
        await self._send_event(
            "ai.transcript.final",
            turn_id=turn_id,
            segment_type=segment_type,
            text=cleaned,
            segment=seg_data,
        )

    async def receive(self, text_data=None, bytes_data=None):
        if bytes_data is not None:
            await self._handle_binary_audio(bytes_data)
            return

        if text_data is None:
            return

        try:
            payload = json.loads(text_data)
        except json.JSONDecodeError:
            await self._send_event(
                "interview.error",
                code="invalid_json",
                message="Malformed WebSocket JSON message.",
                recoverable=True,
            )
            return

        if not isinstance(payload, dict) or not payload.get("type"):
            await self._send_event(
                "interview.error",
                code="invalid_payload",
                message="WebSocket message must include an event type.",
                recoverable=True,
            )
            return

        msg_type = str(payload["type"])

        if msg_type == "auth":
            await self._handle_auth(payload)
            return

        if self.user is None:
            await self._send_event(
                "interview.error",
                code="unauthorized",
                message="WebSocket connection must authenticate first.",
                recoverable=False,
            )
            await self.close(code=4401)
            return

        if msg_type == "ping":
            await self._send_event("pong")
            return
        if msg_type == "auth.refresh":
            await self._handle_auth_refresh(payload)
            return

        if msg_type == "interview.start":
            await self._handle_interview_start()
        elif msg_type == "tts.repeat":
            await self._handle_tts_repeat(payload)
        elif msg_type == "tts.stop":
            await self._cancel_tts_task()
        elif msg_type == "candidate.audio.started":
            await self._handle_candidate_audio_started(payload)
        elif msg_type == "candidate.audio.chunk":
            raw_b64 = payload.get("audio_base64", "")
            if isinstance(raw_b64, str) and raw_b64:
                try:
                    decoded = base64.b64decode(raw_b64, validate=True)
                except Exception:
                    await self._send_event(
                        "interview.error",
                        code="invalid_audio",
                        message="Invalid base64 audio chunk.",
                        recoverable=True,
                    )
                    return
                await self._handle_binary_audio(decoded, turn_id=payload.get("turn_id"))
        elif msg_type == "candidate.audio.stopped":
            await self._handle_candidate_audio_stopped(payload)
        elif msg_type in {"candidate.transcript.partial", "candidate.transcript.final"}:
            await self._handle_client_transcript(payload, is_final=(msg_type == "candidate.transcript.final"))
        elif msg_type == "candidate.answer.complete":
            await self._handle_answer_complete(payload)
        elif msg_type == "interview.retry_turn":
            await self._handle_retry_turn()
        elif msg_type == "interview.pause":
            await self._handle_pause()
        elif msg_type == "interview.resume":
            await self._handle_resume()
        elif msg_type == "interview.end":
            await self._handle_end()
        elif msg_type in {"fullscreen.exited", "fullscreen.entered"}:
            await self._log_voice_event(
                msg_type,
                turn_id=payload.get("turn_id") or self._active_turn_id,
                metadata={
                    "client_timestamp": str(payload.get("client_timestamp", ""))[:64],
                    "reason": str(payload.get("reason", ""))[:120],
                },
            )
        else:
            await self._send_event(
                "interview.error",
                code="unknown_event",
                message=f"Unsupported WebSocket event type: {msg_type}",
                recoverable=True,
            )

    async def _handle_auth(self, payload: dict):
        token = str(payload.get("token", ""))
        user = await database_sync_to_async(authenticate_jwt_user)(token)
        if user is None:
            await self._send_event(
                "interview.error",
                code="auth_failed",
                message="Invalid or expired access token.",
                recoverable=False,
            )
            await self.close(code=4401)
            return

        session_obj = await database_sync_to_async(get_owned_interview_session)(user, self.session_id)
        if session_obj is None:
            await self._send_event(
                "interview.error",
                code="forbidden",
                message="Interview session not found for your account.",
                recoverable=False,
            )
            await self.close(code=4403)
            return

        self.user = user
        self._raw_token = token
        if self._auth_timeout_task and not self._auth_timeout_task.done():
            self._auth_timeout_task.cancel()

        stt_status = STTProviderFactory.get_status()
        tts_status = TTSProviderFactory.get_status()
        self.audio_session = await self._open_audio_session(
            stt_status["provider"], tts_status["provider"]
        )
        session_data, active_turn_id, segments = await self._serialize_owned_session()
        self._active_turn_id = active_turn_id

        await self._send_event(
            "interview.connected",
            session=session_data,
            active_turn_id=active_turn_id,
            audio_session_id=str(self.audio_session.id) if self.audio_session else None,
            stt=stt_status,
            tts=tts_status,
            transcripts=segments,
        )

        # Warm local AI/STT models asynchronously in RAM without delaying interview.connected
        import os
        import sys

        if session_obj.status in {"draft", "active"} and "pytest" not in sys.modules and not os.environ.get("PYTEST_CURRENT_TEST"):
            self._warmup_task = asyncio.create_task(self._warm_providers_background())

    async def _warm_providers_background(self):
        try:
            from apps.resumes.services.ai_provider import OllamaAIProvider, get_ai_provider

            provider = get_ai_provider()
            if isinstance(provider, OllamaAIProvider):
                await asyncio.to_thread(provider.warm_up)
            stt = STTProviderFactory.get_provider()
            if stt.is_available()[0]:
                # Touch model cache safely outside request critical path
                await asyncio.to_thread(stt.create_stream_session, 16000)
        except Exception:
            pass

    async def _handle_auth_refresh(self, payload: dict):
        token = str(payload.get("token", ""))
        user = await database_sync_to_async(authenticate_jwt_user)(token)
        if user is None or user.id != self.user.id:
            await self._send_event(
                "interview.error",
                code="auth_failed",
                message="Refreshed access token is invalid.",
                recoverable=False,
            )
            await self.close(code=4401)
            return
        self._raw_token = token
        await self._send_event("auth.refreshed")

    async def _cancel_tts_task(self):
        if self._tts_task and not self._tts_task.done():
            self._tts_task.cancel()
            try:
                await self._tts_task
            except BaseException:
                pass
        self._tts_task = None

    async def _launch_tts_task(
        self,
        *,
        session_persona: str,
        turn_id: str | None,
        text: str,
        segment_type: str,
    ):
        await self._cancel_tts_task()
        self._tts_task = asyncio.create_task(
            self._stream_ai_speech(
                session_persona=session_persona,
                turn_id=turn_id,
                text=text,
                segment_type=segment_type,
            )
        )

    async def _handle_interview_start(self):
        if not await self._require_valid_auth():
            return
        if self._ai_task and not self._ai_task.done():
            await self._send_event(
                "interview.error",
                code="turn_in_progress",
                message="Another interview action is currently processing.",
                recoverable=True,
            )
            return

        async def _run_start():
            await self._send_event("ai.thinking", message="Preparing your opening interview question...")
            try:
                session = await database_sync_to_async(start_interview_session)(
                    uuid.UUID(self.session_id), self.user
                )
            except (InvalidStateTransitionError, TurnInProgressError) as exc:
                await self._send_event(
                    "interview.error",
                    code="invalid_state",
                    message=str(exc),
                    recoverable=True,
                )
                return
            except RecoverableTurnAIError as exc:
                await self._send_event(
                    "interview.error",
                    code="ai_unavailable",
                    message=exc.user_message,
                    recoverable=True,
                )
                return

            session_data, active_turn_id, _ = await self._serialize_owned_session()
            self._active_turn_id = active_turn_id
            await self._log_voice_event("interview.started", turn_id=active_turn_id)
            await self._send_event(
                "interview.started",
                session=session_data,
                active_turn_id=active_turn_id,
            )
            await self._launch_tts_task(
                session_persona=session.persona,
                turn_id=active_turn_id,
                text=session.current_question,
                segment_type=TranscriptSegment.SegmentType.QUESTION,
            )

        self._ai_task = asyncio.create_task(_run_start())

    async def _handle_tts_repeat(self, payload: dict):
        turn_id = payload.get("turn_id")
        session, turn = await self._get_session_and_turn(turn_id=turn_id)
        if session is None or turn is None:
            return
        text = payload.get("text") or turn.question_text or session.current_question
        if not text:
            return
        await self._launch_tts_task(
            session_persona=session.persona,
            turn_id=str(turn.id),
            text=text,
            segment_type=TranscriptSegment.SegmentType.QUESTION,
        )

    async def _handle_candidate_audio_started(self, payload: dict):
        turn_id = str(payload.get("turn_id") or self._active_turn_id or "")
        if self._active_turn_id and turn_id and turn_id != self._active_turn_id:
            return  # ignore stale turn
        requested = str(payload.get("stt_provider") or self.stt_provider_name).strip().lower()
        self._stt_seg_seq = 0
        if requested in {"local_whisper", "local_vosk"}:
            provider = STTProviderFactory.get_provider(requested)
            ok, msg = provider.is_available()
            if not ok:
                await self._send_event(
                    "interview.error",
                    code="stt_unavailable",
                    message=msg,
                    recoverable=True,
                )
                return
            try:
                sample_rate = int(payload.get("sample_rate") or getattr(settings, "VOICE_AUDIO_SAMPLE_RATE", 16000))
                self.stt_session = await asyncio.to_thread(provider.create_stream_session, sample_rate)
            except STTProviderUnavailableError as exc:
                await self._send_event(
                    "interview.error",
                    code="stt_unavailable",
                    message=str(exc),
                    recoverable=True,
                )
                return
        else:
            self.stt_session = None

        await self._log_voice_event(
            "candidate.audio.started",
            turn_id=turn_id or None,
            metadata={"stt_provider": requested},
        )
        await self._send_event(
            "candidate.audio.started",
            turn_id=turn_id or None,
            stt_provider=requested,
        )

    async def _handle_binary_audio(self, chunk: bytes, turn_id: str | None = None):
        if self.user is None:
            return
        effective_turn_id = str(turn_id or self._active_turn_id or "")
        if self._active_turn_id and effective_turn_id and effective_turn_id != self._active_turn_id:
            return  # discard stale audio cleanly
        try:
            stats = self._audio_processor.inspect_pcm16(
                chunk, sample_rate=getattr(settings, "VOICE_AUDIO_SAMPLE_RATE", 16000)
            )
        except AudioValidationError as exc:
            await self._send_event(
                "interview.error",
                code="audio_validation",
                message=str(exc),
                recoverable=True,
            )
            return

        if self.stt_session is None:
            return

        result = await asyncio.to_thread(self.stt_session.process_chunk, chunk)
        if result and result.text:
            event_type = "candidate.transcript.final" if result.is_final else "candidate.transcript.partial"
            seg_data = None
            if result.is_final:
                delta = result.delta_text or result.text
                self._stt_seg_seq += 1
                seg_data = await self._persist_transcript(
                    speaker=TranscriptSegment.Speaker.CANDIDATE,
                    text=delta,
                    segment_type=TranscriptSegment.SegmentType.ANSWER,
                    is_final=True,
                    seq_no=self.seq + 1,
                    turn_id=effective_turn_id or None,
                    client_event_id=f"stt-seg-{effective_turn_id}-{self._stt_seg_seq}"[:64],
                )
            await self._send_event(
                event_type,
                turn_id=effective_turn_id or None,
                text=result.text,
                committed_text=result.committed_text or (result.text if result.is_final else ""),
                partial_text=result.partial_text,
                delta_text=result.delta_text,
                is_final=result.is_final,
                provider=result.provider,
                latency_ms=result.latency_ms,
                rms_level=stats.rms_level,
                is_silence=stats.is_silence,
                segment=seg_data,
            )

    async def _handle_candidate_audio_stopped(self, payload: dict):
        turn_id = str(payload.get("turn_id") or self._active_turn_id or "")
        finalize_requested = bool(payload.get("finalize_requested", False))
        session_stt = self.stt_session
        self.stt_session = None
        if self._closed:
            return
        if session_stt is not None:
            try:
                result = await asyncio.to_thread(session_stt.finalize)
            except STTProviderUnavailableError as exc:
                await self._send_event(
                    "interview.error",
                    code="stt_unavailable",
                    message=str(exc),
                    recoverable=True,
                    turn_id=turn_id or None,
                )
                return

            if result and result.text:
                # Candidate final transcript is persisted authoritatively once in _handle_answer_complete
                await self._send_event(
                    "candidate.transcript.final",
                    turn_id=turn_id or None,
                    text=result.text,
                    committed_text=result.committed_text or result.text,
                    partial_text="",
                    delta_text=result.delta_text or result.text,
                    is_final=True,
                    empty=False,
                    provider=result.provider,
                    latency_ms=result.latency_ms,
                )
                return

        if finalize_requested:
            await self._send_event(
                "candidate.transcript.final",
                turn_id=turn_id or None,
                text="",
                committed_text="",
                partial_text="",
                delta_text="",
                is_final=True,
                empty=True,
            )

    async def _handle_client_transcript(self, payload: dict, *, is_final: bool):
        turn_id = str(payload.get("turn_id") or self._active_turn_id or "")
        if self._active_turn_id and turn_id and turn_id != self._active_turn_id:
            return
        client_event_id = str(payload.get("client_event_id") or "").strip()[:64]
        if client_event_id:
            if client_event_id in self._seen_event_ids:
                return
            self._seen_event_ids.add(client_event_id)

        result = self._browser_stt.accept_client_transcript(
            text=str(payload.get("text", "")),
            is_final=is_final,
        )
        if not result.text:
            return

        seg_data = None
        if is_final:
            seg_data = await self._persist_transcript(
                speaker=TranscriptSegment.Speaker.CANDIDATE,
                text=result.text,
                segment_type=TranscriptSegment.SegmentType.ANSWER,
                is_final=True,
                seq_no=self.seq + 1,
                turn_id=turn_id or None,
                client_event_id=client_event_id,
            )

        await self._send_event(
            "candidate.transcript.final" if is_final else "candidate.transcript.partial",
            turn_id=turn_id or None,
            text=result.text,
            is_final=is_final,
            provider=result.provider,
            latency_ms=result.latency_ms,
            segment=seg_data,
        )

    async def _handle_answer_complete(self, payload: dict):
        if not await self._require_valid_auth():
            return
        turn_id = str(payload.get("turn_id") or self._active_turn_id or "")
        if self._active_turn_id and turn_id and turn_id != self._active_turn_id:
            await self._send_event(
                "interview.error",
                code="stale_turn",
                message="Answer referenced an earlier turn and was ignored.",
                recoverable=True,
            )
            return
        if self._ai_task and not self._ai_task.done():
            await self._send_event(
                "interview.error",
                code="turn_in_progress",
                message="Interviewer is still generating the previous response.",
                recoverable=True,
            )
            return

        answer_text = normalize_transcript_text(str(payload.get("answer", "")))
        submission_id = str(payload.get("submission_id") or uuid.uuid4())[:64]
        if len(answer_text) < 2:
            await self._send_event(
                "interview.error",
                code="empty_answer",
                message="Please provide or speak an answer before finishing.",
                recoverable=True,
            )
            return

        self.stt_session = None
        await self._cancel_tts_task()

        seg_data = await self._persist_transcript(
            speaker=TranscriptSegment.Speaker.CANDIDATE,
            text=answer_text,
            segment_type=TranscriptSegment.SegmentType.ANSWER,
            is_final=True,
            seq_no=self.seq + 1,
            turn_id=turn_id or None,
            client_event_id=f"cand-answer-{submission_id}"[:64],
        )
        await self._log_voice_event(
            "candidate.answer.completed",
            turn_id=turn_id or None,
            metadata={"submission_id": submission_id},
        )
        await self._send_event(
            "candidate.answer.completed",
            turn_id=turn_id or None,
            answer=answer_text,
            submission_id=submission_id,
            segment=seg_data,
        )

        async def _process_turn():
            await self._send_event("ai.thinking", message="Interviewer is analyzing your response...")
            try:
                updated_session, latest_turn, was_duplicate = await database_sync_to_async(
                    submit_candidate_answer
                )(
                    session_id=uuid.UUID(self.session_id),
                    user=self.user,
                    answer_text=answer_text,
                    submission_id=submission_id,
                )
            except (DuplicateSubmissionError, TurnInProgressError) as exc:
                await self._send_event(
                    "interview.error",
                    code="duplicate_or_locked",
                    message=str(exc),
                    recoverable=True,
                )
                return
            except InvalidStateTransitionError as exc:
                await self._send_event(
                    "interview.error",
                    code="invalid_state",
                    message=str(exc),
                    recoverable=True,
                )
                return
            except RecoverableTurnAIError as exc:
                session_data, active_turn_id, _ = await self._serialize_owned_session()
                self._active_turn_id = active_turn_id
                await self._send_event(
                    "interview.error",
                    code="ai_unavailable",
                    message=exc.user_message,
                    recoverable=True,
                    session=session_data,
                )
                return

            await self._deliver_turn_result(updated_session, latest_turn)

        self._ai_task = asyncio.create_task(_process_turn())

    async def _handle_retry_turn(self):
        if not await self._require_valid_auth():
            return
        if self._ai_task and not self._ai_task.done():
            return

        async def _run_retry():
            await self._send_event("ai.thinking", message="Retrying interviewer response...")
            try:
                updated_session, latest_turn = await database_sync_to_async(retry_pending_turn)(
                    uuid.UUID(self.session_id), self.user
                )
            except (InvalidStateTransitionError, TurnInProgressError) as exc:
                await self._send_event(
                    "interview.error",
                    code="invalid_state",
                    message=str(exc),
                    recoverable=True,
                )
                return
            except RecoverableTurnAIError as exc:
                session_data, active_turn_id, _ = await self._serialize_owned_session()
                await self._send_event(
                    "interview.error",
                    code="ai_unavailable",
                    message=exc.user_message,
                    recoverable=True,
                    session=session_data,
                    active_turn_id=active_turn_id,
                )
                return

            await self._deliver_turn_result(updated_session, latest_turn)

        self._ai_task = asyncio.create_task(_run_retry())

    async def _deliver_turn_result(self, updated_session: InterviewSession, latest_turn: InterviewTurn):
        session_data, next_active_turn_id, _ = await self._serialize_owned_session()
        self._active_turn_id = next_active_turn_id

        if updated_session.status == InterviewSession.Status.COMPLETED:
            closing_speech = latest_turn.spoken_response or (
                "Thank you for your answers today. Your post-interview summary is now ready."
            )
            await self._launch_tts_task(
                session_persona=updated_session.persona,
                turn_id=str(latest_turn.id),
                text=closing_speech,
                segment_type=TranscriptSegment.SegmentType.CLOSING,
            )
            if self.audio_session:
                await database_sync_to_async(update_audio_session_status)(
                    self.audio_session, AudioSession.Status.ENDED
                )
            await self._log_voice_event("interview.completed", turn_id=str(latest_turn.id))
            await self._send_event("interview.completed", session=session_data)
            return

        # Speak acknowledgement/follow-up transition followed by the next dynamic question seamlessly
        spoken_parts = [p for p in [latest_turn.spoken_response, updated_session.current_question] if p]
        combined_speech = " ".join(spoken_parts).strip()
        await self._send_event(
            "interview.turn.updated",
            session=session_data,
            active_turn_id=next_active_turn_id,
        )
        await self._launch_tts_task(
            session_persona=updated_session.persona,
            turn_id=next_active_turn_id or str(latest_turn.id),
            text=combined_speech,
            segment_type=TranscriptSegment.SegmentType.QUESTION,
        )

    async def _handle_pause(self):
        if not await self._require_valid_auth():
            return
        if self._ai_task and not self._ai_task.done():
            self._ai_task.cancel()
        await self._cancel_tts_task()
        self.stt_session = None
        try:
            await database_sync_to_async(pause_interview_session)(uuid.UUID(self.session_id), self.user)
        except (InvalidStateTransitionError, TurnInProgressError) as exc:
            await self._send_event(
                "interview.error",
                code="invalid_state",
                message=str(exc),
                recoverable=True,
            )
            return
        if self.audio_session:
            await database_sync_to_async(update_audio_session_status)(
                self.audio_session, AudioSession.Status.PAUSED
            )
        session_data, active_turn_id, _ = await self._serialize_owned_session()
        await self._send_event("interview.paused", session=session_data, active_turn_id=active_turn_id)

    async def _handle_resume(self):
        if not await self._require_valid_auth():
            return
        try:
            await database_sync_to_async(resume_interview_session)(uuid.UUID(self.session_id), self.user)
        except InvalidStateTransitionError as exc:
            await self._send_event(
                "interview.error",
                code="invalid_state",
                message=str(exc),
                recoverable=True,
            )
            return
        if self.audio_session:
            await database_sync_to_async(update_audio_session_status)(
                self.audio_session, AudioSession.Status.ACTIVE
            )
        session_data, active_turn_id, _ = await self._serialize_owned_session()
        await self._send_event("interview.resumed", session=session_data, active_turn_id=active_turn_id)

    async def _handle_end(self):
        if not await self._require_valid_auth():
            return
        if self._ai_task and not self._ai_task.done():
            self._ai_task.cancel()
        await self._cancel_tts_task()
        self.stt_session = None
        try:
            ended = await database_sync_to_async(end_interview_session)(
                uuid.UUID(self.session_id), self.user
            )
        except (InvalidStateTransitionError, TurnInProgressError) as exc:
            await self._send_event(
                "interview.error",
                code="invalid_state",
                message=str(exc),
                recoverable=True,
            )
            return
        if self.audio_session:
            await database_sync_to_async(update_audio_session_status)(
                self.audio_session, AudioSession.Status.ENDED
            )
        session_data, _, _ = await self._serialize_owned_session()
        await self._log_voice_event("interview.completed")
        await self._send_event(
            "interview.completed",
            session=session_data,
            closing_text="Thank you for completing this interview. Your post-interview summary is now ready.",
            persona=ended.persona,
        )
