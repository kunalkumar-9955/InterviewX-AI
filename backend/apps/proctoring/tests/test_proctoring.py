from datetime import timedelta

from channels.testing import WebsocketCommunicator
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
import pytest
from rest_framework import status
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.interviews.models import InterviewSession
from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded
from apps.placements.services.placement_drive_service import create_placement_drive
from apps.proctoring.models import (
    ProctoringAuditLog,
    ProctoringEvent,
    ProctoringPolicy,
    ProctoringReview,
    ProctoringSession,
)
from apps.proctoring.services.retention_service import purge_expired_proctoring_records
from apps.users.models import User
from config.asgi import application


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def candidate_user(db) -> User:
    return User.objects.create_user(
        email="proctor.candidate@example.com",
        password="StrongPassword123!",
        full_name="Proctor Candidate",
    )


@pytest.fixture
def other_user(db) -> User:
    return User.objects.create_user(
        email="proctor.other@example.com",
        password="StrongPassword123!",
        full_name="Other Candidate",
    )


@pytest.fixture
def admin_user(db) -> User:
    return User.objects.create_user(
        email="proctor.admin@example.com",
        password="StrongPassword123!",
        full_name="Proctor Reviewer",
        is_staff=True,
    )


@pytest.fixture
def interview_session(candidate_user: User) -> InterviewSession:
    return InterviewSession.objects.create(
        user=candidate_user,
        interview_type=InterviewSession.InterviewType.TECHNICAL,
        persona=InterviewSession.Persona.TECHNICAL_INTERVIEWER,
        target_role="Backend Engineer",
        experience_level=InterviewSession.ExperienceLevel.ENTRY,
        duration_minutes=15,
        initial_difficulty=InterviewSession.DifficultyLevel.MEDIUM,
        current_difficulty=InterviewSession.DifficultyLevel.MEDIUM,
        status=InterviewSession.Status.DRAFT,
    )


@pytest.mark.django_db
class TestProctoringConsentAndLifecycle:
    def test_policies_and_cross_user_ownership_enforcement(
        self, api_client: APIClient, candidate_user: User, other_user: User, interview_session: InterviewSession
    ):
        api_client.force_authenticate(user=candidate_user)
        pol_res = api_client.get(reverse("proctoring-policies"))
        assert pol_res.status_code == status.HTTP_200_OK
        policies = pol_res.json()["data"]["policies"]
        assert len(policies) >= 3
        assert pol_res.json()["data"]["capabilities"]["vision"]["biometric_identification"] is False

        create_res = api_client.post(
            reverse("proctoring-session-list-create"),
            {
                "assessment_type": "standalone_interview",
                "interview_session_id": str(interview_session.id),
                "policy_code": "standard-integrity",
            },
            format="json",
        )
        assert create_res.status_code == status.HTTP_201_CREATED
        ps_id = create_res.json()["data"]["id"]

        # Calling create again while non-terminal reuses the same active session cleanly
        create_again = api_client.post(
            reverse("proctoring-session-list-create"),
            {
                "assessment_type": "standalone_interview",
                "interview_session_id": str(interview_session.id),
                "policy_code": "standard-integrity",
            },
            format="json",
        )
        assert create_again.json()["data"]["id"] == ps_id

        # Another candidate cannot create a proctoring session on someone else's interview or read it
        api_client.force_authenticate(user=other_user)
        assert (
            api_client.get(reverse("proctoring-session-detail", args=[ps_id])).status_code
            == status.HTTP_404_NOT_FOUND
        )
        assert (
            api_client.post(
                reverse("proctoring-session-list-create"),
                {
                    "assessment_type": "standalone_interview",
                    "interview_session_id": str(interview_session.id),
                },
                format="json",
            ).status_code
            == status.HTTP_404_NOT_FOUND
        )

    def test_consent_and_strict_sensor_preflight_enforcement(
        self, api_client: APIClient, candidate_user: User
    ):
        ensure_default_catalogue_seeded()
        from apps.placements.models import Company

        tcs = Company.objects.get(slug="tcs")
        role = tcs.roles.first()
        drive = create_placement_drive(
            user=candidate_user,
            company_id=tcs.id,
            role_id=role.id,
            candidate_eligibility_input={"degree": "B.Tech", "cgpa": 8.5, "active_backlogs": 0},
        )
        round1 = drive.rounds.order_by("round_number").first()

        api_client.force_authenticate(user=candidate_user)
        create_res = api_client.post(
            reverse("proctoring-session-list-create"),
            {
                "assessment_type": "aptitude",
                "placement_round_id": str(round1.id),
                "policy_code": "strict-camera-mic",
            },
            format="json",
        )
        assert create_res.status_code == status.HTTP_201_CREATED
        ps_id = create_res.json()["data"]["id"]

        # Events and starting monitoring MUST be rejected before explicit consent
        early_ev = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {"event_type": "tab_hidden", "confidence": 1.0},
            format="json",
        )
        assert early_ev.status_code == status.HTTP_400_BAD_REQUEST

        early_start = api_client.post(
            reverse("proctoring-session-preflight", args=[ps_id]),
            {"start_monitoring": True},
            format="json",
        )
        assert early_start.status_code == status.HTTP_400_BAD_REQUEST

        # Accept consent -> enters preflight
        consent_res = api_client.post(
            reverse("proctoring-session-consent", args=[ps_id]),
            {"accepted": True},
            format="json",
        )
        assert consent_res.status_code == status.HTTP_200_OK
        assert consent_res.json()["data"]["consent_status"] == "accepted"
        assert consent_res.json()["data"]["status"] == "preflight"

        # Strict policy without fallback denies start when camera is denied
        denied_start = api_client.post(
            reverse("proctoring-session-preflight", args=[ps_id]),
            {
                "camera_permission": "denied",
                "microphone_permission": "granted",
                "fullscreen_status": "entered",
                "start_monitoring": True,
            },
            format="json",
        )
        assert denied_start.status_code == status.HTTP_400_BAD_REQUEST

        # Granted camera + mic starts monitoring cleanly
        ok_start = api_client.post(
            reverse("proctoring-session-preflight", args=[ps_id]),
            {
                "camera_permission": "granted",
                "microphone_permission": "granted",
                "fullscreen_status": "entered",
                "vision_model_status": "ready",
                "audio_monitor_status": "active",
                "start_monitoring": True,
            },
            format="json",
        )
        assert ok_start.status_code == status.HTTP_200_OK
        assert ok_start.json()["data"]["status"] == "active"

        # Declining consent on a fresh session aborts cleanly
        interview = InterviewSession.objects.create(
            user=candidate_user, target_role="Decline Test", duration_minutes=10
        )
        ps2 = api_client.post(
            reverse("proctoring-session-list-create"),
            {"assessment_type": "standalone_interview", "interview_session_id": str(interview.id)},
            format="json",
        ).json()["data"]["id"]
        declined = api_client.post(
            reverse("proctoring-session-consent", args=[ps2]),
            {"accepted": False},
            format="json",
        )
        assert declined.status_code == status.HTTP_200_OK
        assert declined.json()["data"]["status"] == "aborted"


@pytest.mark.django_db
class TestRiskEnginePrivacyAdminAppealsAndRetention:
    def _create_active_session(self, api_client: APIClient, user: User, interview: InterviewSession) -> str:
        api_client.force_authenticate(user=user)
        ps_id = api_client.post(
            reverse("proctoring-session-list-create"),
            {
                "assessment_type": "standalone_interview",
                "interview_session_id": str(interview.id),
                "policy_code": "standard-integrity",
            },
            format="json",
        ).json()["data"]["id"]
        api_client.post(
            reverse("proctoring-session-consent", args=[ps_id]),
            {"accepted": True},
            format="json",
        )
        api_client.post(
            reverse("proctoring-session-preflight", args=[ps_id]),
            {"fullscreen_status": "entered", "start_monitoring": True},
            format="json",
        )
        return ps_id

    def test_privacy_rejection_technical_zero_penalty_dedup_and_multi_signal_review(
        self, api_client: APIClient, candidate_user: User, interview_session: InterviewSession
    ):
        ps_id = self._create_active_session(api_client, candidate_user, interview_session)

        # Reject raw media / base64 frame uploads
        raw_reject = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {
                "event_type": "face_present",
                "metadata": {"frame_base64": "data:image/png;base64,AAAA"},
            },
            format="json",
        )
        assert raw_reject.status_code == status.HTTP_400_BAD_REQUEST

        # Technical failures carry zero misconduct penalty
        tech_res = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {
                "events": [
                    {
                        "event_type": "camera_disconnected",
                        "confidence": 1.0,
                        "client_event_id": "tech-1",
                    },
                    {
                        "event_type": "vision_unavailable",
                        "confidence": 1.0,
                        "client_event_id": "tech-2",
                    },
                ]
            },
            format="json",
        )
        assert tech_res.status_code == status.HTTP_201_CREATED
        assert tech_res.json()["data"]["risk_score"] == 0.0
        assert tech_res.json()["data"]["warning_triggered"] is False

        # First confirmed behavioral event -> gentle warning
        ev1 = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {
                "event_type": "fullscreen_exited",
                "confidence": 1.0,
                "duration_ms": 2000,
                "client_event_id": "fs-exit-1",
            },
            format="json",
        )
        assert ev1.status_code == status.HTTP_201_CREATED
        assert ev1.json()["data"]["warning_triggered"] is True
        assert ev1.json()["data"]["warning_level"] == "gentle"
        score_after_one = ev1.json()["data"]["risk_score"]
        assert score_after_one > 0.0

        # Duplicate client_event_id is ignored AND immediate cooldown duplicate does not inflate risk
        dup_client = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {"event_type": "fullscreen_exited", "client_event_id": "fs-exit-1"},
            format="json",
        )
        assert dup_client.json()["data"]["skipped_duplicates"] == 1
        assert dup_client.json()["data"]["risk_score"] == score_after_one

        cooldown_dup = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {"event_type": "fullscreen_exited", "client_event_id": "fs-exit-2"},
            format="json",
        )
        assert cooldown_dup.json()["data"]["risk_score"] == score_after_one

        # Additional independent high-confidence indicators -> elevated/needs_human_review
        multi = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {
                "events": [
                    {
                        "event_type": "multiple_faces",
                        "confidence": 0.92,
                        "duration_ms": 4000,
                        "client_event_id": "mf-1",
                        "metadata": {"face_count": 2},
                    },
                    {
                        "event_type": "multiple_speakers_indicator",
                        "confidence": 0.85,
                        "duration_ms": 3500,
                        "client_event_id": "ms-1",
                    },
                ]
            },
            format="json",
        )
        assert multi.status_code == status.HTTP_201_CREATED
        assert multi.json()["data"]["risk_level"] == "needs_human_review"
        assert multi.json()["data"]["review_status"] == "pending_review"

        complete = api_client.post(reverse("proctoring-session-complete", args=[ps_id]))
        assert complete.status_code == status.HTTP_200_OK
        assert complete.json()["data"]["status"] == "completed"
        assert complete.json()["data"]["technical_issue_count"] == 2
        assert complete.json()["data"]["behavioral_event_count"] == 3

    def test_appeals_admin_review_private_notes_audit_and_retention(
        self,
        api_client: APIClient,
        candidate_user: User,
        other_user: User,
        admin_user: User,
        interview_session: InterviewSession,
    ):
        ps_id = self._create_active_session(api_client, candidate_user, interview_session)
        ev_res = api_client.post(
            reverse("proctoring-session-events", args=[ps_id]),
            {
                "events": [
                    {"event_type": "tab_hidden", "confidence": 1.0, "client_event_id": "th-1"},
                    {"event_type": "multiple_faces", "confidence": 0.95, "duration_ms": 5000, "client_event_id": "mf-2"},
                    {"event_type": "multiple_speakers_indicator", "confidence": 0.9, "duration_ms": 5000, "client_event_id": "ms-2"},
                ]
            },
            format="json",
        )
        mf_id = ev_res.json()["data"]["events"][1]["id"]
        api_client.post(reverse("proctoring-session-complete", args=[ps_id]))

        # Candidate submits an appeal
        appeal_res = api_client.post(
            reverse("proctoring-session-appeals", args=[ps_id]),
            {
                "reason_category": "environment_noise",
                "explanation": "A family member walked briefly behind my desk and spoke.",
                "related_event_id": mf_id,
            },
            format="json",
        )
        assert appeal_res.status_code == status.HTTP_201_CREATED
        appeal_id = appeal_res.json()["data"]["id"]

        # Non-admin candidate MUST receive 403 on admin review endpoints
        assert api_client.get(reverse("proctoring-admin-reviews")).status_code == status.HTTP_403_FORBIDDEN
        api_client.force_authenticate(user=other_user)
        assert api_client.get(reverse("proctoring-session-summary", args=[ps_id])).status_code == status.HTTP_404_NOT_FOUND

        # Admin reviews flagged session, marks multiple_faces invalid, resolves with private note
        api_client.force_authenticate(user=admin_user)
        q_res = api_client.get(reverse("proctoring-admin-reviews"))
        assert q_res.status_code == status.HTTP_200_OK
        reviews = q_res.json()["data"]["reviews"]
        review_id = reviews[0]["id"]

        resolve_res = api_client.post(
            reverse("proctoring-admin-review-resolve", args=[review_id]),
            {
                "status": "cleared",
                "candidate_summary_note": "Reviewed timeline; context verified and session cleared.",
                "private_admin_notes": "INTERNAL ONLY: family member silhouette confirmed harmless.",
                "final_decision": "cleared_after_review",
                "event_updates": [{"event_id": mf_id, "review_state": "invalid"}],
            },
            format="json",
        )
        assert resolve_res.status_code == status.HTTP_200_OK
        assert resolve_res.json()["data"]["session"]["review_status"] == "cleared"
        assert "INTERNAL ONLY" in resolve_res.json()["data"]["private_admin_notes"]
        # Risk score dropped once mf_id was marked invalid
        assert resolve_res.json()["data"]["session"]["risk_score"] < ev_res.json()["data"]["risk_score"]

        # Resolve candidate appeal & verify audit logs
        appeal_resolve = api_client.post(
            reverse("proctoring-admin-appeal-resolve", args=[appeal_id]),
            {
                "status": "accepted",
                "resolution_note": "Appeal accepted; assessment standing preserved.",
                "private_admin_notes": "INTERNAL APPEAL NOTE: verified.",
            },
            format="json",
        )
        assert appeal_resolve.status_code == status.HTTP_200_OK
        assert ProctoringAuditLog.objects.filter(
            session_id=ps_id, action="proctoring.admin_review_resolved"
        ).exists()
        assert ProctoringAuditLog.objects.filter(
            session_id=ps_id, action="proctoring.appeal_resolved"
        ).exists()

        # Candidate summary MUST NEVER expose private_admin_notes
        api_client.force_authenticate(user=candidate_user)
        cand_summary = api_client.get(reverse("proctoring-session-summary", args=[ps_id]))
        assert cand_summary.status_code == status.HTTP_200_OK
        raw_text = cand_summary.content.decode("utf-8")
        assert "INTERNAL ONLY" not in raw_text
        assert "INTERNAL APPEAL NOTE" not in raw_text
        assert cand_summary.json()["data"]["session"]["candidate_review"]["status"] == "cleared"
        assert cand_summary.json()["data"]["session"]["appeals"][0]["status"] == "accepted"

        # Retention enforcement purges metadata once retain_until passes
        ps_obj = ProctoringSession.objects.get(id=ps_id)
        ps_obj.retain_until = timezone.now() - timedelta(days=1)
        ps_obj.save(update_fields=["retain_until"])
        purge_res = purge_expired_proctoring_records()
        assert purge_res["sessions_purged"] >= 1
        ps_obj.refresh_from_db()
        assert ps_obj.retention_purged_at is not None

    def test_rate_limit_on_event_endpoint(
        self, api_client: APIClient, candidate_user: User, interview_session: InterviewSession
    ):
        cache.clear()
        ps_id = self._create_active_session(api_client, candidate_user, interview_session)
        with override_settings(
            REST_FRAMEWORK={
                "DEFAULT_AUTHENTICATION_CLASSES": (
                    "rest_framework_simplejwt.authentication.JWTAuthentication",
                ),
                "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
                "DEFAULT_THROTTLE_RATES": {"proctoring_events": "2/minute"},
            }
        ):
            r1 = api_client.post(
                reverse("proctoring-session-events", args=[ps_id]),
                {"event_type": "window_blur", "client_event_id": "rl-1"},
                format="json",
            )
            r2 = api_client.post(
                reverse("proctoring-session-events", args=[ps_id]),
                {"event_type": "copy_attempt", "client_event_id": "rl-2"},
                format="json",
            )
            r3 = api_client.post(
                reverse("proctoring-session-events", args=[ps_id]),
                {"event_type": "paste_attempt", "client_event_id": "rl-3"},
                format="json",
            )
        assert r1.status_code == status.HTTP_201_CREATED
        assert r2.status_code == status.HTTP_201_CREATED
        assert r3.status_code == status.HTTP_429_TOO_MANY_REQUESTS
        cache.clear()


@pytest.mark.django_db(transaction=True)
class TestProctoringWebSocket:
    def test_websocket_auth_ownership_and_event_ack(self):
        import asyncio
        from channels.db import database_sync_to_async
        from channels.routing import URLRouter
        from django.db import connections
        from rest_framework_simplejwt.tokens import AccessToken
        from apps.proctoring.routing import proctoring_websocket_urlpatterns

        ws_app = URLRouter(proctoring_websocket_urlpatterns)

        user = User.objects.create_user(
            email="ws.proctor@example.com",
            password="StrongPassword123!",
            full_name="WS Proctor",
        )
        other = User.objects.create_user(
            email="ws.other@example.com",
            password="StrongPassword123!",
            full_name="WS Other",
        )
        interview = InterviewSession.objects.create(
            user=user, target_role="WS Role", duration_minutes=10
        )
        policy, _ = ProctoringPolicy.objects.get_or_create(
            code="standard-integrity", defaults={"name": "Standard Integrity Monitoring"}
        )
        ps = ProctoringSession.objects.create(
            user=user,
            policy=policy,
            assessment_type=ProctoringSession.AssessmentType.STANDALONE_INTERVIEW,
            interview_session=interview,
            status=ProctoringSession.Status.ACTIVE,
            consent_status=ProctoringSession.ConsentStatus.ACCEPTED,
        )

        other_token = str(AccessToken.for_user(other))
        owner_token = str(AccessToken.for_user(user))

        async def _run():
            try:
                comm_other = WebsocketCommunicator(ws_app, f"/ws/proctoring/{ps.id}/")
                connected, _ = await comm_other.connect()
                assert connected is True
                await comm_other.send_json_to({"type": "auth", "token": other_token})
                err_msg = await comm_other.receive_json_from()
                assert err_msg["type"] == "proctoring.error"
                await comm_other.disconnect()

                comm = WebsocketCommunicator(ws_app, f"/ws/proctoring/{ps.id}/")
                connected, _ = await comm.connect()
                assert connected is True
                await comm.send_json_to({"type": "auth", "token": owner_token})
                auth_ok = await comm.receive_json_from()
                assert auth_ok["type"] == "proctoring.authenticated"

                await comm.send_json_to(
                    {
                        "type": "proctoring.events",
                        "event": {
                            "event_type": "tab_hidden",
                            "confidence": 1.0,
                            "duration_ms": 1500,
                            "client_event_id": "ws-ev-1",
                        },
                    }
                )
                ack = await comm.receive_json_from()
                assert ack["type"] == "proctoring.ack"
                assert ack["created_count"] == 1
                assert ack["risk_score"] > 0.0
                await comm.disconnect()
            finally:
                await database_sync_to_async(connections.close_all)()

        asyncio.run(_run())
        connections.close_all()
