from typing import Any

from rest_framework import status
from rest_framework.response import Response


def success_response(
    data: Any = None,
    message: str = "Request completed successfully",
    status_code: int = status.HTTP_200_OK,
) -> Response:
    """Build a standardized API success response envelope."""
    return Response(
        {
            "success": True,
            "message": message,
            "data": data,
            "errors": None,
        },
        status=status_code,
    )


def error_response(
    message: str = "Request failed",
    errors: Any = None,
    status_code: int = status.HTTP_400_BAD_REQUEST,
) -> Response:
    """Build a standardized API error response envelope."""
    return Response(
        {
            "success": False,
            "message": message,
            "data": None,
            "errors": errors if errors is not None else {},
        },
        status=status_code,
    )
