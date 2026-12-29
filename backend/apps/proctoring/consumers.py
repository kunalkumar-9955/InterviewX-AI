import asyncio
import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.core.serializers.json import DjangoJSONEncoder

from apps.proctoring.models import ProctoringSession
from apps.proctoring.services.event_processor import (
    EventValidationError,
    ingest_proctoring_events,
)
from apps.proctoring.services.session_service import ProctoringStateError
from apps.voice.permissions import authenticate_jwt_user


class ProctoringConsumer(AsyncWebsocketConsumer):
    """Authenticated WebSocket channel for real-time telemetry and server warning feedback."""

    async def connect(self):
        self.proctoring_session_id = str(self.scope["url_route"]["kwargs"]["session_id"])
        self.user = None
        self._auth_timeout_task = asyncio.create_task(self._enforce_auth_timeout())
        await self.accept()

    async def disconnect(self, close_code):
        if self._auth_timeout_task and not self._auth_timeout_task.done():
            self._auth_timeout_task.cancel()

    async def _enforce_auth_timeout(self):
        await asyncio.sleep(5.0)
        if self.user is None:
            await self.send_json({"type": "proctoring.error", "message": "Authentication timeout."})
            await self.close(code=4401)

    async def send_json(self, payload: dict):
        await self.send(text_data=json.dumps(payload, cls=DjangoJSONEncoder))

    async def receive(self, text_data=None, bytes_data=None):
        if not text_data:
            return
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            await self.send_json({"type": "proctoring.error", "message": "Invalid JSON."})
            return

        msg_type = data.get("type")
        if msg_type == "auth":
            token = str(data.get("token") or "").strip()
            user = await database_sync_to_async(authenticate_jwt_user)(token)
            if user is None:
                await self.send_json({"type": "proctoring.error", "message": "Invalid token."})
                await self.close(code=4401)
                return
            session = await database_sync_to_async(
                lambda: ProctoringSession.objects.filter(
                    id=self.proctoring_session_id, user=user
                ).first()
            )()
            if session is None:
                await self.send_json({"type": "proctoring.error", "message": "Proctoring session not found."})
                await self.close(code=4404)
                return
            self.user = user
            await self.send_json(
                {
                    "type": "proctoring.authenticated",
                    "session_id": str(session.id),
                    "status": session.status,
                    "risk_score": session.risk_score,
                    "risk_level": session.risk_level,
                }
            )
            return

        if self.user is None:
            await self.send_json({"type": "proctoring.error", "message": "Authenticate first."})
            return

        if msg_type == "proctoring.events":
            events_payload = data.get("events") or (
                [data["event"]] if isinstance(data.get("event"), dict) else []
            )
            try:
                result = await database_sync_to_async(self._ingest_sync)(events_payload)
            except (EventValidationError, ProctoringStateError) as exc:
                await self.send_json({"type": "proctoring.error", "message": str(exc)})
                return
            await self.send_json(
                {
                    "type": "proctoring.ack",
                    "created_count": result["created_count"],
                    "risk_score": result["risk_score"],
                    "risk_level": result["risk_level"],
                    "review_status": result["review_status"],
                    "warning_triggered": result["warning_triggered"],
                    "warning_level": result["warning_level"],
                    "warning_message": result["warning_message"],
                    "auto_paused": result["auto_paused"],
                }
            )

    def _ingest_sync(self, events_payload):
        session = ProctoringSession.objects.select_related("policy").get(
            id=self.proctoring_session_id, user=self.user
        )
        return ingest_proctoring_events(
            session=session, user=self.user, events_payload=events_payload
        )
