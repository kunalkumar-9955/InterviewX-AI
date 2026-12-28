from typing import Any

from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed, NotAuthenticated, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler


def _extract_message(exc: Exception, data: Any) -> str:
    if isinstance(exc, ValidationError):
        return "Validation failed"
    if isinstance(exc, (NotAuthenticated, AuthenticationFailed)):
        return "Authentication failed"
    if isinstance(exc, PermissionDenied):
        return "Permission denied"
    if isinstance(data, dict) and isinstance(data.get("detail"), str):
        return data["detail"]
    return "Request failed"


def custom_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """Normalize DRF error responses into the standard InterviewX AI envelope."""
    response = exception_handler(exc, context)
    if response is None:
        return None

    raw_data = response.data
    message = _extract_message(exc, raw_data)

    if isinstance(raw_data, dict):
        errors = raw_data
    elif isinstance(raw_data, list):
        errors = {"non_field_errors": raw_data}
    else:
        errors = {"detail": str(raw_data)}

    response.data = {
        "success": False,
        "message": message,
        "data": None,
        "errors": errors,
    }
    if response.status_code == status.HTTP_401_UNAUTHORIZED and "detail" in errors:
        response.data["message"] = str(errors["detail"])
    return response
