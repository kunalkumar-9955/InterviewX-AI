from abc import ABC, abstractmethod
from dataclasses import dataclass
import math
import struct


@dataclass(frozen=True)
class AudioChunkStats:
    """Measured telemetry extracted from a validated PCM16 audio frame."""

    byte_length: int
    sample_count: int
    duration_ms: int
    rms_level: float
    is_silence: bool


class AudioValidationError(ValueError):
    """Raised when an incoming audio frame violates format or size bounds."""


class BaseAudioProcessor(ABC):
    """Abstract audio chunk validator and analyzer."""

    @abstractmethod
    def inspect_pcm16(self, chunk: bytes, sample_rate: int = 16000) -> AudioChunkStats:
        """Validate a PCM16 chunk and compute energy/silence metrics."""


class PCM16AudioProcessor(BaseAudioProcessor):
    """Validates bounded PCM16 mono chunks and measures RMS energy without saving raw audio."""

    def __init__(self, max_chunk_bytes: int = 65536, silence_rms_threshold: float = 0.012):
        self.max_chunk_bytes = max_chunk_bytes
        self.silence_rms_threshold = silence_rms_threshold

    def inspect_pcm16(self, chunk: bytes, sample_rate: int = 16000) -> AudioChunkStats:
        if not chunk:
            raise AudioValidationError("Audio chunk is empty.")
        if len(chunk) > self.max_chunk_bytes:
            raise AudioValidationError(
                f"Audio chunk exceeds maximum allowed size ({self.max_chunk_bytes} bytes)."
            )
        if len(chunk) % 2 != 0:
            raise AudioValidationError("PCM16 audio chunk must have an even byte length.")
        if sample_rate <= 0:
            raise AudioValidationError("Sample rate must be positive.")

        sample_count = len(chunk) // 2
        samples = struct.unpack(f"<{sample_count}h", chunk)
        mean_sq = sum(sample * sample for sample in samples) / max(1, sample_count)
        rms_normalized = min(1.0, math.sqrt(mean_sq) / 32768.0)
        duration_ms = round((sample_count / sample_rate) * 1000)
        return AudioChunkStats(
            byte_length=len(chunk),
            sample_count=sample_count,
            duration_ms=duration_ms,
            rms_level=round(rms_normalized, 4),
            is_silence=rms_normalized < self.silence_rms_threshold,
        )
