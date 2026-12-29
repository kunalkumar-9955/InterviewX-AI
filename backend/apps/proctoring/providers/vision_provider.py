from apps.proctoring.providers.base import (
    BaseVisionCapabilityProvider,
    CapabilityDescriptor,
)


class MediaPipeVisionCapabilityProvider(BaseVisionCapabilityProvider):
    """Browser-local MediaPipe Tasks Vision (FaceLandmarker) capability specification."""

    def describe(self) -> CapabilityDescriptor:
        return CapabilityDescriptor(
            provider_name="mediapipe_face_landmarker",
            runs_locally_in_browser=True,
            stores_raw_media_by_default=False,
            biometric_identification=False,
            supported_signals=[
                "face_present",
                "face_absent",
                "multiple_faces",
                "head_pose_away",
                "offscreen_gaze",
                "vision_unavailable",
                "camera_disconnected",
            ],
            limitations=[
                "Requires browser WebAssembly/WebGL support and camera permission.",
                "Gaze and head pose are approximate geometric indicators; thinking pauses or dual monitors may trigger false positives.",
                "Does not perform facial recognition, identity matching, or demographic inference.",
            ],
        )
