"""Django settings for InterviewX AI backend."""

from datetime import timedelta
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _env_bool(name: str, default: bool = False) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _env_list(name: str, default: str = "") -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


DEBUG = _env_bool("DJANGO_DEBUG", default=False)
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or (
    "dev-only-insecure-key-change-in-production" if DEBUG else ""
)
if not SECRET_KEY:
    raise RuntimeError("DJANGO_SECRET_KEY environment variable must be set when DEBUG is False.")

ALLOWED_HOSTS = _env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

INSTALLED_APPS = [
    "daphne",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party
    "channels",
    "corsheaders",
    "django_filters",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "drf_spectacular",
    # Local apps
    "apps.common",
    "apps.users",
    "apps.resumes",
    "apps.interviews",
    "apps.voice",
    "apps.evaluations",
    "apps.placements",
    "apps.proctoring",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels.layers.InMemoryChannelLayer",
    }
}

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.getenv("POSTGRES_DB", "interviewx_db"),
        "USER": os.getenv("POSTGRES_USER", "interviewx_user"),
        "PASSWORD": os.getenv("POSTGRES_PASSWORD", ""),
        "HOST": os.getenv("POSTGRES_HOST", "127.0.0.1"),
        "PORT": os.getenv("POSTGRES_PORT", "5432"),
        "CONN_MAX_AGE": 60,
        "OPTIONS": {
            "connect_timeout": 5,
        },
    }
}

AUTH_USER_MODEL = "users.User"

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 8},
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
PRIVATE_STORAGE_ROOT = BASE_DIR / "private_storage"

# Phase 2: Resume Intelligence settings
RESUME_MAX_FILE_SIZE_MB = int(os.getenv("RESUME_MAX_FILE_SIZE_MB", "5"))
RESUME_MAX_FILE_SIZE_BYTES = RESUME_MAX_FILE_SIZE_MB * 1024 * 1024
RESUME_MAX_PAGES = int(os.getenv("RESUME_MAX_PAGES", "30"))

# AI Provider settings
AI_ENABLED = _env_bool("AI_ENABLED", default=True)
AI_PROVIDER = os.getenv("AI_PROVIDER", "ollama").strip().lower()
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2").strip()
OLLAMA_THINK = _env_bool("OLLAMA_THINK", default=False)
OLLAMA_KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "30m").strip()
AI_TIMEOUT_SECONDS = int(os.getenv("AI_TIMEOUT_SECONDS", "90"))
AI_ALLOW_EXTERNAL_PROVIDER = _env_bool("AI_ALLOW_EXTERNAL_PROVIDER", default=False)

# Phase 4: Voice & Real-Time Speech settings
VOICE_ENABLED = _env_bool("VOICE_ENABLED", default=True)
VOICE_STT_PROVIDER = os.getenv("VOICE_STT_PROVIDER", "local_whisper").strip().lower()
VOICE_WHISPER_MODEL = os.getenv("VOICE_WHISPER_MODEL", "base.en").strip()
VOICE_WHISPER_MODELS_DIR = os.getenv(
    "VOICE_WHISPER_MODELS_DIR",
    str(PRIVATE_STORAGE_ROOT / "models" / "whisper"),
)
VOICE_VOSK_MODEL_PATH = os.getenv(
    "VOICE_VOSK_MODEL_PATH",
    str(PRIVATE_STORAGE_ROOT / "models" / "vosk-model-small-en-us-0.15"),
)
VOICE_TTS_PROVIDER = os.getenv("VOICE_TTS_PROVIDER", "edge_tts").strip().lower()
VOICE_TTS_FALLBACK_PROVIDER = os.getenv("VOICE_TTS_FALLBACK_PROVIDER", "local_sapi").strip().lower()
VOICE_TTS_ALLOW_EXTERNAL_PROVIDER = _env_bool("VOICE_TTS_ALLOW_EXTERNAL_PROVIDER", default=True)
VOICE_TTS_TIMEOUT_SECONDS = int(os.getenv("VOICE_TTS_TIMEOUT_SECONDS", "25"))
VOICE_MAX_AUDIO_CHUNK_BYTES = int(os.getenv("VOICE_MAX_AUDIO_CHUNK_BYTES", "65536"))
VOICE_AUDIO_SAMPLE_RATE = int(os.getenv("VOICE_AUDIO_SAMPLE_RATE", "16000"))

# Phase 5: Evaluation Engine settings
EVALUATION_AUTO_BACKGROUND = _env_bool("EVALUATION_AUTO_BACKGROUND", default=True)

# Phase 7: Intelligent Proctoring & Assessment Integrity settings
PROCTORING_ENABLED = _env_bool("PROCTORING_ENABLED", default=True)
PROCTORING_DEFAULT_RETENTION_DAYS = int(os.getenv("PROCTORING_DEFAULT_RETENTION_DAYS", "30"))
PROCTORING_STORE_RAW_MEDIA_DEFAULT = False
PROCTORING_MAX_EVENT_BATCH = int(os.getenv("PROCTORING_MAX_EVENT_BATCH", "25"))
PROCTORING_MAX_METADATA_BYTES = int(os.getenv("PROCTORING_MAX_METADATA_BYTES", "4096"))

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_FILTER_BACKENDS": (
        "django_filters.rest_framework.DjangoFilterBackend",
    ),
    "DEFAULT_THROTTLE_RATES": {
        "interview_ai": os.getenv("INTERVIEW_AI_RATE_LIMIT", "30/minute"),
        "interview_tts": os.getenv("VOICE_TTS_RATE_LIMIT", "60/minute"),
        "proctoring_events": os.getenv("PROCTORING_EVENTS_RATE_LIMIT", "120/minute"),
    },
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "apps.common.exceptions.custom_exception_handler",
    "DEFAULT_RENDERER_CLASSES": (
        "rest_framework.renderers.JSONRenderer",
    ),
}

ACCESS_TOKEN_LIFETIME_MINUTES = int(os.getenv("ACCESS_TOKEN_LIFETIME_MINUTES", "15"))
REFRESH_TOKEN_LIFETIME_DAYS = int(os.getenv("REFRESH_TOKEN_LIFETIME_DAYS", "7"))

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=ACCESS_TOKEN_LIFETIME_MINUTES),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=REFRESH_TOKEN_LIFETIME_DAYS),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "ALGORITHM": "HS256",
    "SIGNING_KEY": SECRET_KEY,
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
}

# Refresh token HttpOnly cookie settings
AUTH_REFRESH_COOKIE_NAME = "interviewx_refresh_token"
AUTH_COOKIE_SECURE = _env_bool("AUTH_COOKIE_SECURE", default=not DEBUG)
AUTH_COOKIE_SAMESITE = os.getenv("AUTH_COOKIE_SAMESITE", "Lax")
AUTH_COOKIE_DOMAIN = os.getenv("AUTH_COOKIE_DOMAIN") or None
AUTH_REFRESH_COOKIE_PATH = "/api/v1/auth/"
AUTH_REFRESH_COOKIE_MAX_AGE = REFRESH_TOKEN_LIFETIME_DAYS * 24 * 60 * 60

# CORS / CSRF
CORS_ALLOWED_ORIGINS = _env_list(
    "CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
)
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = _env_list(
    "CSRF_TRUSTED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
)

SPECTACULAR_SETTINGS = {
    "TITLE": "InterviewX AI API",
    "DESCRIPTION": "Phase 1 & Phase 2 API — Authentication, User Profiles & Resume Intelligence",
    "VERSION": "1.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# Basic security headers
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "[%(asctime)s] %(levelname)s %(name)s: %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": "INFO" if not DEBUG else "DEBUG",
    },
    "loggers": {
        "django": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
    },
}
