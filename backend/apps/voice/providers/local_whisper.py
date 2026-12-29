import os
from pathlib import Path
import re
import threading
import time

from django.conf import settings

from apps.voice.providers.browser_stt_adapter import normalize_transcript_text
from apps.voice.providers.local_stt import LocalVoskSTTProvider
from apps.voice.services.base_stt import (
    BaseSTTProvider,
    BaseSTTStreamSession,
    STTProviderUnavailableError,
    STTResult,
)

_WHISPER_CACHE_LOCK = threading.Lock()
_CACHED_WHISPER_MODELS: dict[tuple[str, str], object] = {}

_BLANK_MARKER_RE = re.compile(
    r"(\[(?:blank_audio|silence|music|applause|noise)\]|^\((?:silence|music|noise)\)$)",
    re.IGNORECASE,
)


_WHISPER_DOMAIN_PROMPT = (
    "Technical interview terms: Python, Django REST Framework, PostgreSQL, Redis, "
    "JWT, SQL, FastAPI, Docker, React, API, CI/CD, Kubernetes."
)


def _resolve_whisper_model_spec(model_name: str | None, models_dir: str | None) -> tuple[str, Path, Path]:
    name = (model_name or getattr(settings, "VOICE_WHISPER_MODEL", "base.en")).strip()
    root = Path(
        models_dir
        or getattr(settings, "VOICE_WHISPER_MODELS_DIR", "")
        or Path(settings.PRIVATE_STORAGE_ROOT) / "models" / "whisper"
    )
    direct = root / f"ggml-{name}.bin"
    if direct.is_file():
        return name, root, direct
    # Graceful offline fallback between base.en and small.en when one is present locally
    alt = "small.en" if name == "base.en" else "base.en"
    fallback_path = root / f"ggml-{alt}.bin"
    if fallback_path.is_file():
        return alt, root, fallback_path
    return name, root, direct


def _load_whisper_model(model_name: str, models_dir: Path):
    key = (model_name, str(models_dir.resolve()))
    with _WHISPER_CACHE_LOCK:
        cached = _CACHED_WHISPER_MODELS.get(key)
        if cached is not None:
            return cached
        try:
            from pywhispercpp.model import Model

            threads = max(2, min(8, os.cpu_count() or 4))
            model = Model(
                model_name,
                models_dir=str(models_dir),
                n_threads=threads,
                print_realtime=False,
                print_progress=False,
                redirect_whispercpp_logs_to=None,
            )
        except Exception as exc:
            raise STTProviderUnavailableError(
                f"Unable to load local Whisper speech model ({model_name}): {exc}"
            ) from exc
        _CACHED_WHISPER_MODELS[key] = model
        return model


def _clean_whisper_text(raw: str) -> str:
    cleaned = _BLANK_MARKER_RE.sub(" ", raw or "")
    return normalize_transcript_text(cleaned)


class _HybridWhisperStreamSession(BaseSTTStreamSession):
    """Stream Vosk partials live while buffering RAM-only PCM16 for accurate Whisper finalization."""

    def __init__(
        self,
        *,
        whisper_model,
        model_name: str,
        sample_rate: int,
        provider_name: str,
        vosk_session: BaseSTTStreamSession | None,
        max_buffer_bytes: int = 3_840_000,  # ~120s of 16kHz mono PCM16 in RAM only
    ):
        self._whisper_model = whisper_model
        self._model_name = model_name
        self._sample_rate = max(8000, int(sample_rate))
        self.provider_name = provider_name
        self._vosk_session = vosk_session
        self._max_buffer_bytes = max_buffer_bytes
        self._pcm_buffer = bytearray()
        self._speech_samples = 0
        self._last_live_text = ""

    def process_chunk(self, pcm16_bytes: bytes) -> STTResult | None:
        if not pcm16_bytes:
            return None

        import numpy as np

        if len(self._pcm_buffer) + len(pcm16_bytes) <= self._max_buffer_bytes:
            self._pcm_buffer.extend(pcm16_bytes)

        arr = np.frombuffer(pcm16_bytes, dtype=np.int16)
        if arr.size > 0:
            rms = float(np.sqrt(np.mean((arr.astype(np.float32) / 32768.0) ** 2)))
            if rms >= 0.015:
                self._speech_samples += int(arr.size)

        if self._vosk_session is None:
            return None

        vosk_res = self._vosk_session.process_chunk(pcm16_bytes)
        if vosk_res is None or not vosk_res.text:
            return None

        self._last_live_text = vosk_res.text
        # Keep streaming Vosk updates provisional (is_final=False) until Whisper finalizes cleanly
        return STTResult(
            text=vosk_res.text,
            is_final=False,
            provider=self.provider_name,
            latency_ms=vosk_res.latency_ms,
            committed_text=vosk_res.committed_text or vosk_res.text,
            partial_text=vosk_res.partial_text,
            delta_text="",
        )

    def _transcribe_buffer(self) -> tuple[str, int]:
        import numpy as np

        t0 = time.perf_counter()
        raw_bytes = bytes(self._pcm_buffer)
        if not raw_bytes or self._speech_samples < int(self._sample_rate * 0.12):
            return "", 0

        pcm = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        if self._sample_rate != 16000:
            n_out = max(1, int(round(pcm.size * 16000 / self._sample_rate)))
            x_old = np.linspace(0.0, 1.0, pcm.size, endpoint=False)
            x_new = np.linspace(0.0, 1.0, n_out, endpoint=False)
            pcm = np.interp(x_new, x_old, pcm).astype(np.float32)

        # Trim long leading/trailing silence while retaining 250ms padding around speech
        abs_pcm = np.abs(pcm)
        active = np.where(abs_pcm >= 0.018)[0]
        if active.size == 0:
            return "", 0
        pad = int(0.25 * 16000)
        start = max(0, int(active[0]) - pad)
        end = min(pcm.size, int(active[-1]) + pad)
        trimmed = pcm[start:end]
        if trimmed.size < int(0.2 * 16000):
            return "", 0

        segments = self._whisper_model.transcribe(
            trimmed,
            language="en",
            temperature=0.0,
            no_speech_thold=0.6,
            suppress_blank=True,
            initial_prompt=_WHISPER_DOMAIN_PROMPT,
        )
        raw_text = " ".join(seg.text.strip() for seg in segments if getattr(seg, "text", None))
        cleaned = _clean_whisper_text(raw_text)
        latency_ms = max(0, round((time.perf_counter() - t0) * 1000))
        return cleaned, latency_ms

    def finalize(self) -> STTResult | None:
        t0 = time.perf_counter()
        vosk_final_text = ""
        try:
            if self._vosk_session is not None:
                vosk_res = self._vosk_session.finalize()
                if vosk_res and vosk_res.text:
                    vosk_final_text = vosk_res.text

            try:
                text, latency_ms = self._transcribe_buffer()
            except Exception:
                text = vosk_final_text or self._last_live_text
                latency_ms = max(0, round((time.perf_counter() - t0) * 1000))

            if not text:
                return None

            return STTResult(
                text=text,
                is_final=True,
                provider=self.provider_name,
                latency_ms=latency_ms,
                committed_text=text,
                partial_text="",
                delta_text=text,
                metadata={"whisper_model": self._model_name},
            )
        finally:
            self._pcm_buffer.clear()
            self._vosk_session = None


class LocalWhisperSTTProvider(BaseSTTProvider):
    """High-accuracy offline English STT powered by Whisper.cpp + Vosk live partial stream."""

    provider_name = "local_whisper"
    is_external = False

    def __init__(self, model_name: str | None = None, models_dir: str | None = None):
        self._configured_model = model_name
        self._configured_dir = models_dir

    def is_available(self) -> tuple[bool, str]:
        try:
            import numpy  # noqa: F401
            import pywhispercpp  # noqa: F401
        except ImportError:
            return False, "pywhispercpp or numpy package is not installed."

        resolved_name, _, bin_path = _resolve_whisper_model_spec(
            self._configured_model, self._configured_dir
        )
        if not bin_path.is_file():
            return False, f"Local Whisper model file ({bin_path.name}) not found."
        return True, f"Local offline Whisper ({resolved_name}) ready."

    def create_stream_session(self, sample_rate: int = 16000) -> BaseSTTStreamSession:
        available, reason = self.is_available()
        if not available:
            raise STTProviderUnavailableError(reason)
        resolved_name, models_dir, _ = _resolve_whisper_model_spec(
            self._configured_model, self._configured_dir
        )
        whisper_model = _load_whisper_model(resolved_name, models_dir)

        vosk_session = None
        vosk_provider = LocalVoskSTTProvider()
        if vosk_provider.is_available()[0]:
            try:
                vosk_session = vosk_provider.create_stream_session(sample_rate=sample_rate)
            except STTProviderUnavailableError:
                vosk_session = None

        return _HybridWhisperStreamSession(
            whisper_model=whisper_model,
            model_name=resolved_name,
            sample_rate=sample_rate,
            provider_name=self.provider_name,
            vosk_session=vosk_session,
        )

    def transcribe_pcm16(self, pcm16_bytes: bytes, sample_rate: int = 16000) -> STTResult:
        t0 = time.perf_counter()
        session = self.create_stream_session(sample_rate=sample_rate)
        # Skip duplicate Vosk work when doing batch transcription
        if isinstance(session, _HybridWhisperStreamSession):
            session._vosk_session = None
        session.process_chunk(pcm16_bytes)
        final = session.finalize()
        return STTResult(
            text=final.text if final else "",
            is_final=True,
            provider=self.provider_name,
            latency_ms=max(0, round((time.perf_counter() - t0) * 1000)),
            committed_text=final.text if final else "",
            partial_text="",
            delta_text=final.text if final else "",
        )
