from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class CapabilityDescriptor:
    provider_name: str
    runs_locally_in_browser: bool
    stores_raw_media_by_default: bool
    biometric_identification: bool
    supported_signals: list[str]
    limitations: list[str]

    def to_dict(self) -> dict[str, Any]:
        return {
            "provider_name": self.provider_name,
            "runs_locally_in_browser": self.runs_locally_in_browser,
            "stores_raw_media_by_default": self.stores_raw_media_by_default,
            "biometric_identification": self.biometric_identification,
            "supported_signals": self.supported_signals,
            "limitations": self.limitations,
        }


class BaseVisionCapabilityProvider(ABC):
    """Describes client-side vision proctoring capabilities and validation rules."""

    @abstractmethod
    def describe(self) -> CapabilityDescriptor:
        """Return honest capability metadata without fabricating runtime detection."""


class BaseAudioCapabilityProvider(ABC):
    """Describes client-side audio monitoring capabilities and non-biometric boundaries."""

    @abstractmethod
    def describe(self) -> CapabilityDescriptor:
        """Return honest audio monitoring capability metadata."""
