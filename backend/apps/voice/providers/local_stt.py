import json
from pathlib import Path
import threading
import time

from django.conf import settings

from apps.voice.providers.browser_stt_adapter import normalize_transcript_text
from apps.voice.services.base_stt import (
    BaseSTTProvider,
    BaseSTTStreamSession,
    STTProviderUnavailableError,
    STTResult,
)

_MODEL_CACHE_LOCK = threading.Lock()
_CACHED_MODELS: dict[str, object] = {}


def _load_vosk_model(model_path: str):
    path_str = str(Path(model_path).resolve())
    with _MODEL_CACHE_LOCK:
        cached = _CACHED_MODELS.get(path_str)
        if cached is not None:
            return cached
        try:
            import vosk

            vosk.SetLogLevel(-1)
            model = vosk.Model(path_str)
        except Exception as exc:
            raise STTProviderUnavailableError(
                f"Unable to load local Vosk speech model from configured path: {exc}"
            ) from exc
        _CACHED_MODELS[path_str] = model
        return model


class _VoskSTTStreamSession(BaseSTTStreamSession):
    """Streaming KaldiRecognizer session producing real partial and final transcripts."""

    def __init__(self, model, sample_rate: int, provider_name: str):
        import vosk

        self.provider_name = provider_name
        self.recognizer = vosk.KaldiRecognizer(model, float(sample_rate))
        self.recognizer.SetWords(False)
        self._last_partial = ""
        self._final_segments: list[str] = []

    def process_chunk(self, pcm16_bytes: bytes) -> STTResult | None:
        if not pcm16_bytes:
            return None
        t0 = time.perf_counter()
        if self.recognizer.AcceptWaveform(pcm16_bytes):
            payload = json.loads(self.recognizer.Result() or "{}")
            text = normalize_transcript_text(payload.get("text", ""))
            self._last_partial = ""
            if text and (not self._final_segments or self._final_segments[-1].lower() != text.lower()):
                self._final_segments.append(text)
            full_final = " ".join(self._final_segments).strip()
            if not full_final:
                return None
            return STTResult(
                text=full_final,
                is_final=True,
                provider=self.provider_name,
                latency_ms=max(0, round((time.perf_counter() - t0) * 1000)),
                committed_text=full_final,
                partial_text="",
                delta_text=text,
            )

        payload = json.loads(self.recognizer.PartialResult() or "{}")
        partial = normalize_transcript_text(payload.get("partial", ""))
        if not partial or partial == self._last_partial:
            return None
        self._last_partial = partial
        prefix = " ".join(self._final_segments).strip()
        combined = f"{prefix} {partial}".strip() if prefix else partial
        return STTResult(
            text=combined,
            is_final=False,
            provider=self.provider_name,
            latency_ms=max(0, round((time.perf_counter() - t0) * 1000)),
            committed_text=prefix,
            partial_text=partial,
            delta_text="",
        )

    def finalize(self) -> STTResult | None:
        t0 = time.perf_counter()
        payload = json.loads(self.recognizer.FinalResult() or "{}")
        tail = normalize_transcript_text(payload.get("text", ""))
        self._last_partial = ""
        if tail and (not self._final_segments or self._final_segments[-1].lower() != tail.lower()):
            self._final_segments.append(tail)
        full_final = " ".join(self._final_segments).strip()
        if not full_final:
            return None
        return STTResult(
            text=full_final,
            is_final=True,
            provider=self.provider_name,
            latency_ms=max(0, round((time.perf_counter() - t0) * 1000)),
            committed_text=full_final,
            partial_text="",
            delta_text=tail,
        )


class LocalVoskSTTProvider(BaseSTTProvider):
    """Offline streaming English STT powered by Vosk."""

    provider_name = "local_vosk"

    def __init__(self, model_path: str | None = None):
        self.model_path = model_path or getattr(settings, "VOICE_VOSK_MODEL_PATH", "")

    def is_available(self) -> tuple[bool, str]:
        if not self.model_path:
            return False, "VOICE_VOSK_MODEL_PATH is not configured."
        path = Path(self.model_path)
        if not path.is_dir():
            return False, f"Local Vosk model directory not found at configured path ({path.name})."
        try:
            import vosk  # noqa: F401
        except ImportError:
            return False, "vosk Python package is not installed."
        return True, f"Local offline Vosk STT ready ({path.name})."

    def create_stream_session(self, sample_rate: int = 16000) -> BaseSTTStreamSession:
        available, reason = self.is_available()
        if not available:
            raise STTProviderUnavailableError(reason)
        model = _load_vosk_model(self.model_path)
        return _VoskSTTStreamSession(model=model, sample_rate=sample_rate, provider_name=self.provider_name)

    def transcribe_pcm16(self, pcm16_bytes: bytes, sample_rate: int = 16000) -> STTResult:
        t0 = time.perf_counter()
        session = self.create_stream_session(sample_rate=sample_rate)
        step = 8000
        for offset in range(0, len(pcm16_bytes), step):
            session.process_chunk(pcm16_bytes[offset : offset + step])
        final = session.finalize()
        return STTResult(
            text=final.text if final else "",
            is_final=True,
            provider=self.provider_name,
            latency_ms=max(0, round((time.perf_counter() - t0) * 1000)),
        )
