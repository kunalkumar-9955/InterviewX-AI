from apps.proctoring.models import ProctoringEvent

VISION_EVENT_SPECS: dict[str, dict[str, str]] = {
    "face_present": {
        "category": ProctoringEvent.Category.VISION,
        "classification": ProctoringEvent.Classification.INFORMATIONAL,
        "default_source": "mediapipe_face_landmarker",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "face_absent": {
        "category": ProctoringEvent.Category.VISION,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "mediapipe_face_landmarker",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
    "multiple_faces": {
        "category": ProctoringEvent.Category.VISION,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "mediapipe_face_landmarker",
        "severity": ProctoringEvent.Severity.HIGH,
    },
    "offscreen_gaze": {
        "category": ProctoringEvent.Category.VISION,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "mediapipe_face_landmarker",
        "severity": ProctoringEvent.Severity.LOW,
    },
    "head_pose_away": {
        "category": ProctoringEvent.Category.VISION,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "mediapipe_face_landmarker",
        "severity": ProctoringEvent.Severity.LOW,
    },
    "vision_unavailable": {
        "category": ProctoringEvent.Category.TECHNICAL,
        "classification": ProctoringEvent.Classification.TECHNICAL,
        "default_source": "mediapipe_face_landmarker",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "camera_disconnected": {
        "category": ProctoringEvent.Category.TECHNICAL,
        "classification": ProctoringEvent.Classification.TECHNICAL,
        "default_source": "mediapipe_face_landmarker",
        "severity": ProctoringEvent.Severity.LOW,
    },
}
