from contextlib import contextmanager
from decimal import Decimal
import os
import sys
import threading
from typing import Any

from django.conf import settings
from django.db.models import F

from apps.saas.models import AIUsageLog, SubscriptionUsage

_ctx_local = threading.local()


def _get_current_context() -> dict[str, Any]:
    return getattr(_ctx_local, "ai_context", {}) or {}


@contextmanager
def ai_usage_context(
    *,
    user=None,
    request_type: str = AIUsageLog.RequestType.OTHER,
    interview_session_id=None,
    resume_id=None,
):
    """Bind non-sensitive telemetry attribution for AI calls within the current execution context."""
    prev = _get_current_context()
    merged = {
        "user": user if user is not None else prev.get("user"),
        "request_type": request_type or prev.get("request_type", AIUsageLog.RequestType.OTHER),
        "interview_session_id": interview_session_id or prev.get("interview_session_id"),
        "resume_id": resume_id or prev.get("resume_id"),
    }
    _ctx_local.ai_context = merged
    try:
        yield
    finally:
        _ctx_local.ai_context = prev


def get_process_memory_mb() -> float | None:
    """Measure current process resident memory cleanly without requiring third-party packages."""
    try:
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
                _fields_ = [
                    ("cb", wintypes.DWORD),
                    ("PageFaultCount", wintypes.DWORD),
                    ("PeakWorkingSetSize", ctypes.c_size_t),
                    ("WorkingSetSize", ctypes.c_size_t),
                    ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                    ("PagefileUsage", ctypes.c_size_t),
                    ("PeakPagefileUsage", ctypes.c_size_t),
                ]

            counters = PROCESS_MEMORY_COUNTERS()
            counters.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
            handle = ctypes.windll.kernel32.GetCurrentProcess()
            if ctypes.windll.psapi.GetProcessMemoryInfo(
                handle, ctypes.byref(counters), counters.cb
            ):
                return round(counters.WorkingSetSize / (1024 * 1024), 2)
        else:
            import resource

            rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            return round(rss / 1024.0, 2)
    except Exception:
        return None
    return None


def record_ai_usage_event(
    *,
    provider_name: str,
    model_name: str,
    duration_ms: int,
    status: str = AIUsageLog.Status.SUCCESS,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
    prompt_chars: int = 0,
    response_chars: int = 0,
    failure_reason: str = "",
    retry_count: int = 0,
    user=None,
    request_type: str | None = None,
    interview_session_id=None,
    resume_id=None,
) -> None:
    """Persist AI usage & local inference cost estimate safely; never interrupts active interviews."""
    try:
        ctx = _get_current_context()
        eff_user = user or ctx.get("user")
        eff_type = request_type or ctx.get("request_type") or AIUsageLog.RequestType.OTHER
        eff_interview = interview_session_id or ctx.get("interview_session_id")
        eff_resume = resume_id or ctx.get("resume_id")

        estimated_tokens: int | None = None
        if input_tokens is not None or output_tokens is not None:
            token_source = AIUsageLog.TokenSource.PROVIDER
            total_tokens = (input_tokens or 0) + (output_tokens or 0)
        elif prompt_chars > 0 or response_chars > 0:
            token_source = AIUsageLog.TokenSource.ESTIMATED
            estimated_tokens = max(1, (prompt_chars + response_chars) // 4)
            total_tokens = estimated_tokens
        else:
            token_source = AIUsageLog.TokenSource.UNAVAILABLE
            total_tokens = 0

        # Local Ollama actual monetary API cost is $0.00; compute conservative local compute estimate
        rate_per_1k = Decimal(str(getattr(settings, "AI_ESTIMATED_COST_PER_1K_TOKENS_USD", "0.000100")))
        est_cost = (
            (Decimal(total_tokens) / Decimal(1000)) * rate_per_1k
            if total_tokens > 0
            else Decimal("0.000000")
        )
        actual_cost = Decimal("0.000000") if provider_name == "ollama" else est_cost

        AIUsageLog.objects.create(
            user=eff_user if getattr(eff_user, "pk", None) else None,
            provider_name=str(provider_name)[:32],
            model_name=str(model_name or "unknown")[:64],
            request_type=eff_type,
            interview_session_id=eff_interview,
            resume_id=eff_resume,
            duration_ms=max(0, int(duration_ms)),
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            estimated_tokens=estimated_tokens,
            token_count_source=token_source,
            actual_cost_usd=actual_cost,
            estimated_cost_usd=est_cost.quantize(Decimal("0.000001")),
            memory_mb=get_process_memory_mb(),
            status=status,
            failure_reason=str(failure_reason)[:255],
            retry_count=max(0, int(retry_count)),
        )

        if getattr(eff_user, "pk", None) and status == AIUsageLog.Status.SUCCESS:
            from apps.saas.services.usage_service import current_period_key

            period = current_period_key()
            usage_row, _ = SubscriptionUsage.objects.get_or_create(
                user=eff_user, period_key=period
            )
            SubscriptionUsage.objects.filter(id=usage_row.id).update(
                ai_requests_used=F("ai_requests_used") + 1
            )
    except Exception:
        # Telemetry write failures must never break interviews or evaluations
        pass
