import asyncio
from collections import OrderedDict
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
import wave

from django.conf import settings

from apps.voice.services.base_tts import (
    BaseTTSProvider,
    TTSProviderUnavailableError,
    TTSResult,
    TTSWordBoundary,
)

EDGE_VOICE_BY_PERSONA: dict[str, str] = {
    "friendly_hr": "en-US-JennyNeural",
    "strict_hr": "en-US-AriaNeural",
    "technical_interviewer": "en-US-GuyNeural",
    "senior_engineer": "en-US-AndrewMultilingualNeural",
}

SAPI_VOICE_BY_PERSONA: dict[str, str] = {
    "friendly_hr": "Microsoft Zira Desktop",
    "strict_hr": "Microsoft Zira Desktop",
    "technical_interviewer": "Microsoft David Desktop",
    "senior_engineer": "Microsoft David Desktop",
}

_TTS_CACHE_LOCK = threading.Lock()
_TTS_CACHE: OrderedDict[str, TTSResult] = OrderedDict()
_TTS_CACHE_MAX_ENTRIES = 48


def _get_cached_tts(cache_key: str) -> TTSResult | None:
    with _TTS_CACHE_LOCK:
        item = _TTS_CACHE.get(cache_key)
        if item is not None:
            _TTS_CACHE.move_to_end(cache_key)
        return item


def _put_cached_tts(cache_key: str, result: TTSResult) -> None:
    with _TTS_CACHE_LOCK:
        _TTS_CACHE[cache_key] = result
        _TTS_CACHE.move_to_end(cache_key)
        while len(_TTS_CACHE) > _TTS_CACHE_MAX_ENTRIES:
            _TTS_CACHE.popitem(last=False)


def _clean_tts_text(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "")).strip()
    return cleaned[:2500]


def _estimate_word_boundaries(text: str, total_duration_ms: int) -> list[TTSWordBoundary]:
    words = [w for w in text.split(" ") if w]
    if not words:
        return []
    duration = max(400, total_duration_ms)
    step = max(80, duration // len(words))
    boundaries: list[TTSWordBoundary] = []
    for idx, word in enumerate(words):
        boundaries.append(
            TTSWordBoundary(
                text=word,
                offset_ms=idx * step,
                duration_ms=step,
            )
        )
    return boundaries


class EdgeTTSProvider(BaseTTSProvider):
    """Natural neural English TTS powered by edge-tts with exact WordBoundary timings."""

    provider_name = "edge_tts"
    is_external = True

    def __init__(self, timeout_seconds: int | None = None):
        self.timeout_seconds = timeout_seconds or int(
            getattr(settings, "VOICE_TTS_TIMEOUT_SECONDS", 25)
        )

    def is_available(self) -> tuple[bool, str]:
        if not getattr(settings, "VOICE_TTS_ALLOW_EXTERNAL_PROVIDER", True):
            return False, "External TTS provider is disabled by configuration."
        try:
            import edge_tts  # noqa: F401
        except ImportError:
            return False, "edge-tts package is not installed."
        return True, "Edge Neural English TTS ready."

    async def synthesize(
        self,
        text: str,
        *,
        persona: str = "technical_interviewer",
        voice_override: str | None = None,
    ) -> TTSResult:
        available, reason = self.is_available()
        if not available:
            raise TTSProviderUnavailableError(reason)

        cleaned = _clean_tts_text(text)
        if not cleaned:
            raise TTSProviderUnavailableError("Cannot synthesize empty speech text.")

        voice = voice_override or EDGE_VOICE_BY_PERSONA.get(persona, "en-US-GuyNeural")
        cache_key = f"edge:{voice}:{hashlib.sha256(cleaned.encode('utf-8')).hexdigest()}"
        cached = _get_cached_tts(cache_key)
        if cached is not None:
            return TTSResult(
                audio_bytes=cached.audio_bytes,
                mime_type=cached.mime_type,
                voice=cached.voice,
                provider=cached.provider,
                latency_ms=0,
                word_boundaries=cached.word_boundaries,
            )

        import edge_tts

        t0 = time.perf_counter()

        async def _stream_audio() -> tuple[bytes, list[TTSWordBoundary]]:
            communicator = edge_tts.Communicate(cleaned, voice, boundary="WordBoundary")
            audio = bytearray()
            boundaries: list[TTSWordBoundary] = []
            async for chunk in communicator.stream():
                ctype = chunk.get("type")
                if ctype == "audio":
                    audio.extend(chunk.get("data", b""))
                elif ctype == "WordBoundary":
                    boundaries.append(
                        TTSWordBoundary(
                            text=str(chunk.get("text", "")),
                            offset_ms=max(0, round(int(chunk.get("offset", 0)) / 10000)),
                            duration_ms=max(40, round(int(chunk.get("duration", 0)) / 10000)),
                        )
                    )
            return bytes(audio), boundaries

        try:
            audio_bytes, boundaries = await asyncio.wait_for(
                _stream_audio(), timeout=self.timeout_seconds
            )
        except Exception as exc:
            raise TTSProviderUnavailableError(f"Neural TTS synthesis failed: {exc}") from exc

        if not audio_bytes:
            raise TTSProviderUnavailableError("Neural TTS returned an empty audio stream.")

        result = TTSResult(
            audio_bytes=audio_bytes,
            mime_type="audio/mpeg",
            voice=voice,
            provider=self.provider_name,
            latency_ms=max(1, round((time.perf_counter() - t0) * 1000)),
            word_boundaries=boundaries or _estimate_word_boundaries(cleaned, 3000),
        )
        _put_cached_tts(cache_key, result)
        return result


class LocalSapiTTSProvider(BaseTTSProvider):
    """100% offline Windows System.Speech SAPI WAV synthesizer fallback."""

    provider_name = "local_sapi"
    is_external = False

    def __init__(self, timeout_seconds: int = 20):
        self.timeout_seconds = timeout_seconds

    def is_available(self) -> tuple[bool, str]:
        if sys.platform != "win32":
            return False, "Windows System.Speech SAPI is only available on Windows hosts."
        return True, "Offline Windows SAPI WAV TTS ready."

    def _synthesize_sync(self, cleaned: str, voice: str) -> TTSResult:
        t0 = time.perf_counter()
        tmp_fd, tmp_path = tempfile.mkstemp(suffix=".wav")
        os.close(tmp_fd)
        ps_script = (
            "Add-Type -AssemblyName System.Speech; "
            "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            "try { $synth.SelectVoice($env:IVX_TTS_VOICE) } catch {}; "
            "$synth.Rate = 0; "
            "$synth.SetOutputToWaveFile($env:IVX_TTS_OUT); "
            "$synth.Speak($env:IVX_TTS_TEXT); "
            "$synth.Dispose()"
        )
        env = os.environ.copy()
        env["IVX_TTS_VOICE"] = voice
        env["IVX_TTS_OUT"] = tmp_path
        env["IVX_TTS_TEXT"] = cleaned

        try:
            proc = subprocess.run(
                ["powershell", "-NoProfile", "-NonInteractive", "-Sta", "-Command", ps_script],
                env=env,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                timeout=self.timeout_seconds,
                check=False,
            )
            if proc.returncode != 0 or not Path(tmp_path).exists():
                raise TTSProviderUnavailableError("Local SAPI speech synthesis failed.")

            audio_bytes = Path(tmp_path).read_bytes()
            if len(audio_bytes) <= 44:
                raise TTSProviderUnavailableError("Local SAPI returned empty WAV audio.")

            with wave.open(tmp_path, "rb") as wf:
                duration_ms = round((wf.getnframes() / max(1, wf.getframerate())) * 1000)

            return TTSResult(
                audio_bytes=audio_bytes,
                mime_type="audio/wav",
                voice=voice,
                provider=self.provider_name,
                latency_ms=max(1, round((time.perf_counter() - t0) * 1000)),
                word_boundaries=_estimate_word_boundaries(cleaned, duration_ms),
            )
        except TTSProviderUnavailableError:
            raise
        except Exception as exc:
            raise TTSProviderUnavailableError(f"Local SAPI synthesis error: {exc}") from exc
        finally:
            Path(tmp_path).unlink(missing_ok=True)

    async def synthesize(
        self,
        text: str,
        *,
        persona: str = "technical_interviewer",
        voice_override: str | None = None,
    ) -> TTSResult:
        available, reason = self.is_available()
        if not available:
            raise TTSProviderUnavailableError(reason)

        cleaned = _clean_tts_text(text)
        if not cleaned:
            raise TTSProviderUnavailableError("Cannot synthesize empty speech text.")

        voice = voice_override or SAPI_VOICE_BY_PERSONA.get(persona, "Microsoft David Desktop")
        cache_key = f"sapi:{voice}:{hashlib.sha256(cleaned.encode('utf-8')).hexdigest()}"
        cached = _get_cached_tts(cache_key)
        if cached is not None:
            return TTSResult(
                audio_bytes=cached.audio_bytes,
                mime_type=cached.mime_type,
                voice=cached.voice,
                provider=cached.provider,
                latency_ms=0,
                word_boundaries=cached.word_boundaries,
            )

        result = await asyncio.to_thread(self._synthesize_sync, cleaned, voice)
        _put_cached_tts(cache_key, result)
        return result
