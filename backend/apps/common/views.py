from django.db import DatabaseError, connections
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response


class HealthCheckView(APIView):
    """Health check endpoint verifying service and PostgreSQL availability."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def get(self, request: Request):
        try:
            with connections["default"].cursor() as cursor:
                cursor.execute("SELECT 1;")
                cursor.fetchone()
        except DatabaseError:
            return error_response(
                message="Database connection failed",
                errors={"database": ["PostgreSQL is unreachable."]},
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return success_response(
            data={
                "status": "healthy",
                "service": "interviewx-ai-backend",
                "database": "connected",
            },
            message="Service is healthy",
            status_code=status.HTTP_200_OK,
        )
