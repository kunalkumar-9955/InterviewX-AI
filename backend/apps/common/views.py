from django.db import DatabaseError, connections
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.views import APIView

from apps.common.responses import error_response, success_response
from apps.saas.services.health_service import check_database_health, check_storage_health


class LivenessCheckView(APIView):
    """Lightweight process liveness probe."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def get(self, request: Request):
        return success_response(
            data={"status": "alive", "service": "interviewx-ai-backend"},
            message="Service is alive",
            status_code=status.HTTP_200_OK,
        )


class ReadinessCheckView(APIView):
    """Readiness probe verifying PostgreSQL connectivity and private storage writability."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def get(self, request: Request):
        db = check_database_health()
        storage = check_storage_health()
        ready = db["status"] == "connected" and storage["status"] == "writable"
        if not ready:
            return error_response(
                message="Service dependencies are not ready",
                errors={"database": db["status"], "storage": storage["status"]},
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return success_response(
            data={
                "status": "ready",
                "database": db["status"],
                "database_response_ms": db["response_time_ms"],
                "storage": storage["status"],
            },
            message="Service is ready",
            status_code=status.HTTP_200_OK,
        )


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
