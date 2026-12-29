from apps.proctoring.models import ProctoringPolicy

DEFAULT_EVENT_WEIGHTS = {
    "tab_hidden": {"weight": 10.0, "cooldown_seconds": 12, "default_severity": "medium"},
    "window_blur": {"weight": 6.0, "cooldown_seconds": 12, "default_severity": "low"},
    "fullscreen_exited": {"weight": 12.0, "cooldown_seconds": 10, "default_severity": "medium"},
    "fullscreen_entered": {"weight": 0.0, "cooldown_seconds": 2, "default_severity": "info"},
    "copy_attempt": {"weight": 7.0, "cooldown_seconds": 8, "default_severity": "low"},
    "paste_attempt": {"weight": 9.0, "cooldown_seconds": 8, "default_severity": "medium"},
    "context_menu_attempt": {"weight": 4.0, "cooldown_seconds": 8, "default_severity": "low"},
    "shortcut_attempt": {"weight": 8.0, "cooldown_seconds": 8, "default_severity": "medium"},
    "page_unload": {"weight": 10.0, "cooldown_seconds": 10, "default_severity": "medium"},
    "unexpected_reload": {"weight": 10.0, "cooldown_seconds": 15, "default_severity": "medium"},
    "face_present": {"weight": 0.0, "cooldown_seconds": 10, "default_severity": "info"},
    "face_absent": {"weight": 12.0, "cooldown_seconds": 15, "default_severity": "medium"},
    "multiple_faces": {"weight": 20.0, "cooldown_seconds": 15, "default_severity": "high"},
    "offscreen_gaze": {"weight": 5.0, "cooldown_seconds": 15, "default_severity": "low"},
    "head_pose_away": {"weight": 6.0, "cooldown_seconds": 15, "default_severity": "low"},
    "vision_unavailable": {"weight": 0.0, "cooldown_seconds": 30, "default_severity": "info"},
    "camera_disconnected": {"weight": 0.0, "cooldown_seconds": 15, "default_severity": "low"},
    "speech_detected": {"weight": 0.0, "cooldown_seconds": 10, "default_severity": "info"},
    "background_speech_indicator": {"weight": 9.0, "cooldown_seconds": 15, "default_severity": "medium"},
    "multiple_speakers_indicator": {"weight": 16.0, "cooldown_seconds": 15, "default_severity": "high"},
    "excessive_background_noise": {"weight": 0.0, "cooldown_seconds": 20, "default_severity": "info"},
    "mic_disconnected": {"weight": 0.0, "cooldown_seconds": 15, "default_severity": "low"},
    "audio_interruption": {"weight": 0.0, "cooldown_seconds": 15, "default_severity": "info"},
    "audio_monitor_unavailable": {"weight": 0.0, "cooldown_seconds": 30, "default_severity": "info"},
    "monitoring_paused": {"weight": 0.0, "cooldown_seconds": 2, "default_severity": "info"},
    "monitoring_resumed": {"weight": 0.0, "cooldown_seconds": 2, "default_severity": "info"},
    "technical_failure": {"weight": 0.0, "cooldown_seconds": 15, "default_severity": "low"},
    "recovery_succeeded": {"weight": 0.0, "cooldown_seconds": 10, "default_severity": "info"},
}

DEFAULT_WARNING_THRESHOLDS = {
    "first_warning_score": 8.0,
    "elevated_score": 25.0,
    "high_review_score": 50.0,
    "independent_categories_for_review": 2,
}

DEFAULT_POLICIES = [
    {
        "code": "standard-integrity",
        "name": "Standard Integrity Monitoring",
        "version": "1.0.0",
        "assessment_scope": ProctoringPolicy.AssessmentScope.ALL,
        "require_consent": True,
        "require_camera": False,
        "require_microphone": False,
        "require_fullscreen": True,
        "allow_browser_only_fallback": True,
        "sensitivity": ProctoringPolicy.Sensitivity.BALANCED,
        "auto_pause_on_high_risk": False,
        "store_evidence_snapshots": False,
        "retention_days": 30,
        "event_weights": DEFAULT_EVENT_WEIGHTS,
        "warning_thresholds": DEFAULT_WARNING_THRESHOLDS,
        "disclosure_summary": (
            "Monitors fullscreen state, tab visibility, and optional local camera/microphone "
            "presence indicators in your browser. Raw video frames and audio recordings are "
            "not uploaded or stored. Automated events are signals for human review, never proof of misconduct."
        ),
        "is_active": True,
    },
    {
        "code": "strict-camera-mic",
        "name": "Strict Camera & Audio Proctoring",
        "version": "1.0.0",
        "assessment_scope": ProctoringPolicy.AssessmentScope.PLACEMENT_ROUND,
        "require_consent": True,
        "require_camera": True,
        "require_microphone": True,
        "require_fullscreen": True,
        "allow_browser_only_fallback": False,
        "sensitivity": ProctoringPolicy.Sensitivity.BALANCED,
        "auto_pause_on_high_risk": True,
        "store_evidence_snapshots": False,
        "retention_days": 30,
        "event_weights": DEFAULT_EVENT_WEIGHTS,
        "warning_thresholds": DEFAULT_WARNING_THRESHOLDS,
        "disclosure_summary": (
            "Requires explicit consent, camera face-presence indicators, microphone audio "
            "activity checks, fullscreen mode, and browser focus monitoring. All computer vision "
            "and audio analysis runs locally in your browser without storing raw media."
        ),
        "is_active": True,
    },
    {
        "code": "voice-interview-standard",
        "name": "Voice Interview Integrity Monitoring",
        "version": "1.0.0",
        "assessment_scope": ProctoringPolicy.AssessmentScope.STANDALONE_INTERVIEW,
        "require_consent": True,
        "require_camera": False,
        "require_microphone": True,
        "require_fullscreen": True,
        "allow_browser_only_fallback": True,
        "sensitivity": ProctoringPolicy.Sensitivity.BALANCED,
        "auto_pause_on_high_risk": False,
        "store_evidence_snapshots": False,
        "retention_days": 30,
        "event_weights": DEFAULT_EVENT_WEIGHTS,
        "warning_thresholds": DEFAULT_WARNING_THRESHOLDS,
        "disclosure_summary": (
            "Coordinates with your active interview microphone stream and monitors fullscreen and "
            "tab visibility events. Optional local camera face presence runs strictly in-browser "
            "with zero raw video storage."
        ),
        "is_active": True,
    },
]


def seed_default_policies() -> list[ProctoringPolicy]:
    policies: list[ProctoringPolicy] = []
    for cfg in DEFAULT_POLICIES:
        policy, _ = ProctoringPolicy.objects.get_or_create(
            code=cfg["code"],
            defaults=cfg,
        )
        policies.append(policy)
    return policies


def get_policy_by_code_or_default(code: str | None = None, assessment_type: str = "") -> ProctoringPolicy:
    seed_default_policies()
    if code:
        policy = ProctoringPolicy.objects.filter(code=code, is_active=True).first()
        if policy:
            return policy
    if assessment_type in {"standalone_interview", "placement_interview"}:
        policy = ProctoringPolicy.objects.filter(
            code="voice-interview-standard", is_active=True
        ).first()
        if policy:
            return policy
    return ProctoringPolicy.objects.filter(is_active=True).order_by("name").first()
