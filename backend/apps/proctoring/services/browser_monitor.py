from apps.proctoring.models import ProctoringEvent

BROWSER_EVENT_SPECS: dict[str, dict[str, str]] = {
    "tab_hidden": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
    "window_blur": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.LOW,
    },
    "fullscreen_entered": {
        "category": ProctoringEvent.Category.LIFECYCLE,
        "classification": ProctoringEvent.Classification.LIFECYCLE,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.INFO,
    },
    "fullscreen_exited": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
    "copy_attempt": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.LOW,
    },
    "paste_attempt": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
    "context_menu_attempt": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.LOW,
    },
    "shortcut_attempt": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "browser_dom",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
    "page_unload": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "client_lifecycle",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
    "unexpected_reload": {
        "category": ProctoringEvent.Category.BROWSER,
        "classification": ProctoringEvent.Classification.BEHAVIORAL,
        "default_source": "client_lifecycle",
        "severity": ProctoringEvent.Severity.MEDIUM,
    },
}
