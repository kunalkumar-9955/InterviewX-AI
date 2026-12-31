from datetime import timedelta
import json

from django.urls import reverse
from django.utils import timezone
import pytest
from rest_framework import status
from rest_framework.test import APIClient

from apps.evaluations.models import InterviewEvaluation
from apps.interviews.models import InterviewSession, InterviewTurn
from apps.placements.models import (
    AssessmentAnswer,
    AssessmentQuestion,
    Company,
    CompanyRecruitmentTemplate,
    CompanyRole,
    PlacementAuditEvent,
    PlacementDrive,
    PlacementRound,
    PlacementRoundResult,
)
from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded
from apps.placements.services.question_generation_service import select_questions_for_round
from apps.resumes.models import ExtractedResumeProfile, Resume
from apps.users.models import User


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def user_a() -> User:
    return User.objects.create_user(
        email="place.a@example.com",
        password="StrongPassword123!",
        full_name="Candidate One",
    )


@pytest.fixture
def user_b() -> User:
    return User.objects.create_user(
        email="place.b@example.com",
        password="StrongPassword123!",
        full_name="Candidate Two",
    )


@pytest.fixture
def admin_user() -> User:
    return User.objects.create_user(
        email="place.admin@example.com",
        password="StrongPassword123!",
        full_name="Placement Admin",
        is_staff=True,
    )


@pytest.mark.django_db
class TestCatalogueEligibilityAndVersioning:
    def test_seeded_catalogue_contains_11_companies_and_role_specific_questions(
        self, api_client: APIClient, user_a: User
    ):
        api_client.force_authenticate(user=user_a)
        res = api_client.get(reverse("placement-company-list"))
        assert res.status_code == status.HTTP_200_OK
        companies = res.json()["data"]["companies"]
        names = {c["name"] for c in companies}
        for expected in (
            "TCS",
            "Infosys",
            "Wipro",
            "Accenture",
            "Cognizant",
            "Capgemini",
            "HCLTech",
            "Tech Mahindra",
            "Amazon",
            "Microsoft",
            "Google",
        ):
            assert expected in names

        # Filter by role
        ai_res = api_client.get(reverse("placement-company-list"), {"role": "AI Engineer"})
        assert ai_res.status_code == status.HTTP_200_OK
        assert any(c["name"] == "Microsoft" for c in ai_res.json()["data"]["companies"])

        # Role-specific technical question differentiation
        py_role = CompanyRole.objects.get(company__slug="tcs", slug="python-developer")
        fe_role = CompanyRole.objects.get(company__slug="capgemini", slug="frontend-developer")
        py_tpl = py_role.templates.first()
        fe_tpl = fe_role.templates.first()
        py_drive = PlacementDrive.objects.create(
            user=user_a,
            company=py_role.company,
            role=py_role,
            template=py_tpl,
            template_version=py_tpl.version,
            allow_duplicate_active=True,
        )
        fe_drive = PlacementDrive.objects.create(
            user=user_a,
            company=fe_role.company,
            role=fe_role,
            template=fe_tpl,
            template_version=fe_tpl.version,
            allow_duplicate_active=True,
        )
        r_py = PlacementRound.objects.create(
            drive=py_drive,
            round_number=1,
            name="Tech",
            round_type="technical_test",
            topics=py_role.technical_topics,
            question_count=5,
        )
        r_fe = PlacementRound.objects.create(
            drive=fe_drive,
            round_number=1,
            name="Tech",
            round_type="technical_test",
            topics=fe_role.technical_topics,
            question_count=5,
        )
        q_py = {q.id for q in select_questions_for_round(py_drive, r_py)}
        q_fe = {q.id for q in select_questions_for_round(fe_drive, r_fe)}
        assert q_py != q_fe

    def test_eligibility_distinguishes_eligible_ineligible_unknown_and_allows_practice(
        self, api_client: APIClient, user_a: User
    ):
        ensure_default_catalogue_seeded()
        tcs = Company.objects.get(slug="tcs")
        role = CompanyRole.objects.get(company=tcs, slug="software-engineer")
        api_client.force_authenticate(user=user_a)

        # Incomplete inputs -> unknown (not rejected)
        unknown_res = api_client.post(
            reverse("placement-eligibility-check"),
            {"company_id": str(tcs.id), "role_id": str(role.id), "candidate_eligibility_input": {}},
            format="json",
        )
        assert unknown_res.status_code == status.HTTP_200_OK
        assert unknown_res.json()["data"]["eligibility_status"] == "unknown"
        assert "cgpa" in unknown_res.json()["data"]["details"]["missing_fields"]

        # Unmet CGPA & active backlog -> ineligible + practice label
        inelig_res = api_client.post(
            reverse("placement-eligibility-check"),
            {
                "company_id": str(tcs.id),
                "role_id": str(role.id),
                "candidate_eligibility_input": {
                    "degree": "B.Tech",
                    "branch": "CSE",
                    "graduation_year": 2026,
                    "cgpa": 5.2,
                    "active_backlogs": 2,
                },
                "practice_override": True,
            },
            format="json",
        )
        assert inelig_res.json()["data"]["eligibility_status"] == "ineligible"
        assert inelig_res.json()["data"]["details"]["practice_override"] is True

        # Complete qualifying inputs -> eligible
        elig_res = api_client.post(
            reverse("placement-eligibility-check"),
            {
                "company_id": str(tcs.id),
                "role_id": str(role.id),
                "candidate_eligibility_input": {
                    "degree": "B.Tech",
                    "branch": "CSE",
                    "graduation_year": 2026,
                    "cgpa": 8.4,
                    "active_backlogs": 0,
                    "skills": ["Python", "SQL", "OOP"],
                },
            },
            format="json",
        )
        assert elig_res.json()["data"]["eligibility_status"] == "eligible"

    def test_template_versioning_and_duplicate_drive_guard(
        self, api_client: APIClient, user_a: User, admin_user: User
    ):
        ensure_default_catalogue_seeded()
        tcs = Company.objects.get(slug="tcs")
        role = CompanyRole.objects.get(company=tcs, slug="software-engineer")

        api_client.force_authenticate(user=user_a)
        create_res = api_client.post(
            reverse("placement-drive-list-create"),
            {
                "company_id": str(tcs.id),
                "role_id": str(role.id),
                "schedule_mode": "accelerated_practice",
            },
            format="json",
        )
        assert create_res.status_code == status.HTTP_201_CREATED
        drive_id = create_res.json()["data"]["id"]
        assert create_res.json()["data"]["template_version"] == "1.0.0"

        # Duplicate active drive blocked unless allow_duplicate_active=True
        dup_res = api_client.post(
            reverse("placement-drive-list-create"),
            {"company_id": str(tcs.id), "role_id": str(role.id)},
            format="json",
        )
        assert dup_res.status_code == status.HTTP_409_CONFLICT

        # Admin publishes template v2.0.0 -> existing drive retains v1.0.0 snapshot
        api_client.force_authenticate(user=admin_user)
        tpl_res = api_client.post(
            reverse("placement-admin-template-create"),
            {
                "company_id": str(tcs.id),
                "role_id": str(role.id),
                "version": "2.0.0",
                "is_active": True,
                "rounds": [
                    {
                        "round_number": 1,
                        "name": "Updated Aptitude",
                        "round_type": "aptitude",
                        "topics": ["Quantitative Aptitude"],
                        "duration_minutes": 15,
                        "question_count": 4,
                        "max_marks": 40,
                        "passing_percentage": 50,
                    }
                ],
            },
            format="json",
        )
        assert tpl_res.status_code == status.HTTP_201_CREATED

        api_client.force_authenticate(user=user_a)
        detail = api_client.get(reverse("placement-drive-detail", args=[drive_id])).json()["data"]
        assert detail["template_version"] == "1.0.0"
        assert len(detail["rounds"]) == 5


@pytest.mark.django_db
class TestAssessmentScoringSchedulingAndSecurity:
    def test_aptitude_negative_marking_idempotency_and_locked_rounds(
        self, api_client: APIClient, user_a: User, user_b: User
    ):
        ensure_default_catalogue_seeded()
        tcs = Company.objects.get(slug="tcs")
        role = CompanyRole.objects.get(company=tcs, slug="software-engineer")
        api_client.force_authenticate(user=user_a)

        drive_res = api_client.post(
            reverse("placement-drive-list-create"),
            {
                "company_id": str(tcs.id),
                "role_id": str(role.id),
                "schedule_mode": "accelerated_practice",
            },
            format="json",
        )
        drive_id = drive_res.json()["data"]["id"]
        rounds = drive_res.json()["data"]["rounds"]
        r1_id = rounds[0]["id"]
        r2_id = rounds[1]["id"]

        # Locked round 2 cannot be started before qualifying round 1
        locked_attempt = api_client.post(
            reverse("placement-round-start", args=[drive_id, r2_id])
        )
        assert locked_attempt.status_code == status.HTTP_400_BAD_REQUEST

        # Start drive and Round 1
        assert api_client.post(reverse("placement-drive-start", args=[drive_id])).status_code == 200
        assert api_client.post(reverse("placement-round-start", args=[drive_id, r1_id])).status_code == 200

        # Ensure public questions endpoint NEVER exposes correct_answer
        q_res = api_client.get(reverse("placement-round-questions", args=[drive_id, r1_id]))
        assert q_res.status_code == status.HTTP_200_OK
        items = q_res.json()["data"]["items"]
        assert len(items) > 0
        assert "correct_answer" not in items[0]["question"]

        # Submit all correct answers using DB ground truth -> verify full score & Round 2 unlock
        answers_payload = []
        for item in items:
            q_obj = AssessmentQuestion.objects.get(id=item["question"]["id"])
            answers_payload.append(
                {
                    "question_id": str(q_obj.id),
                    "selected_answer": q_obj.correct_answer,
                    "is_marked_for_review": False,
                }
            )
        save_res = api_client.post(
            reverse("placement-round-answers", args=[drive_id, r1_id]),
            {"answers": answers_payload},
            format="json",
        )
        assert save_res.status_code == status.HTTP_200_OK

        submit_res = api_client.post(
            reverse("placement-round-submit", args=[drive_id, r1_id]),
            {"submission_id": "sub-apt-1"},
            format="json",
        )
        assert submit_res.status_code == status.HTTP_200_OK
        s_data = submit_res.json()["data"]
        assert s_data["result"]["qualified"] is True
        assert s_data["result"]["percentage"] == 100.0
        assert s_data["drive"]["rounds"][1]["status"] == "upcoming"

        # Idempotent replay does not duplicate or mutate result
        replay_res = api_client.post(
            reverse("placement-round-submit", args=[drive_id, r1_id]),
            {"submission_id": "sub-apt-1"},
            format="json",
        )
        assert replay_res.status_code == status.HTTP_200_OK
        assert replay_res.json()["data"]["idempotent_replay"] is True

        # Modifying answers after submission is forbidden
        late_edit = api_client.post(
            reverse("placement-round-answers", args=[drive_id, r1_id]),
            {"answers": answers_payload[:1]},
            format="json",
        )
        assert late_edit.status_code == status.HTTP_400_BAD_REQUEST

        # Cross-user ownership enforcement -> User B gets 404 everywhere
        api_client.force_authenticate(user=user_b)
        assert (
            api_client.get(reverse("placement-drive-detail", args=[drive_id])).status_code
            == status.HTTP_404_NOT_FOUND
        )
        assert (
            api_client.get(reverse("placement-round-questions", args=[drive_id, r1_id])).status_code
            == status.HTTP_404_NOT_FOUND
        )
        assert (
            api_client.get(reverse("placement-drive-results", args=[drive_id])).status_code
            == status.HTTP_404_NOT_FOUND
        )

    def test_negative_marking_disqualification_and_timer_expiry(
        self, api_client: APIClient, user_a: User
    ):
        ensure_default_catalogue_seeded()
        tcs = Company.objects.get(slug="tcs")
        role = CompanyRole.objects.get(company=tcs, slug="software-engineer")
        api_client.force_authenticate(user=user_a)

        drive_res = api_client.post(
            reverse("placement-drive-list-create"),
            {"company_id": str(tcs.id), "role_id": str(role.id)},
            format="json",
        )
        drive_id = drive_res.json()["data"]["id"]
        r1_id = drive_res.json()["data"]["rounds"][0]["id"]
        api_client.post(reverse("placement-round-start", args=[drive_id, r1_id]))

        items = api_client.get(
            reverse("placement-round-questions", args=[drive_id, r1_id])
        ).json()["data"]["items"]

        # Submit intentionally wrong answers -> negative marking & rejection
        wrong_payload = []
        for item in items:
            q_obj = AssessmentQuestion.objects.get(id=item["question"]["id"])
            wrong = (
                {"value": 999999}
                if q_obj.question_format == "numerical"
                else {"key": "Z"}
            )
            wrong_payload.append({"question_id": str(q_obj.id), "selected_answer": wrong})

        api_client.post(
            reverse("placement-round-answers", args=[drive_id, r1_id]),
            {"answers": wrong_payload},
            format="json",
        )

        # Force timer expiry before save/submit check
        r1 = PlacementRound.objects.get(id=r1_id)
        attempt = r1.assessment_attempt
        attempt.expires_at = timezone.now() - timedelta(minutes=2)
        attempt.save(update_fields=["expires_at"])

        exp_save = api_client.post(
            reverse("placement-round-answers", args=[drive_id, r1_id]),
            {"answers": wrong_payload[:1]},
            format="json",
        )
        assert exp_save.status_code == status.HTTP_200_OK
        assert exp_save.json()["data"]["auto_expired"] is True

        r1.refresh_from_db()
        assert r1.status == PlacementRound.Status.NOT_QUALIFIED
        assert r1.round_result.negative_marks_deducted > 0
        assert r1.drive.status == PlacementDrive.Status.REJECTED

    def test_multi_day_result_gating_and_simulation_clock(
        self, api_client: APIClient, user_a: User
    ):
        ensure_default_catalogue_seeded()
        tcs = Company.objects.get(slug="tcs")
        role = CompanyRole.objects.get(company=tcs, slug="software-engineer")
        api_client.force_authenticate(user=user_a)

        drive_res = api_client.post(
            reverse("placement-drive-list-create"),
            {
                "company_id": str(tcs.id),
                "role_id": str(role.id),
                "schedule_mode": "multi_day_simulation",
            },
            format="json",
        )
        assert drive_res.status_code == status.HTTP_201_CREATED
        drive_id = drive_res.json()["data"]["id"]
        rounds = drive_res.json()["data"]["rounds"]
        r1_id = rounds[0]["id"]
        r2_id = rounds[1]["id"]

        # Start R1 & R2? Wait: simulate R2 (which has +60 min delay in multi_day) by shifting R1 release in future
        r1 = PlacementRound.objects.get(id=r1_id)
        r1.result_release_at = timezone.now() + timedelta(hours=3)
        r1.save(update_fields=["result_release_at"])

        api_client.post(reverse("placement-round-start", args=[drive_id, r1_id]))
        items = api_client.get(
            reverse("placement-round-questions", args=[drive_id, r1_id])
        ).json()["data"]["items"]
        ans = [
            {
                "question_id": str(it["question"]["id"]),
                "selected_answer": AssessmentQuestion.objects.get(id=it["question"]["id"]).correct_answer,
            }
            for it in items
        ]
        api_client.post(
            reverse("placement-round-answers", args=[drive_id, r1_id]),
            {"answers": ans},
            format="json",
        )
        sub_res = api_client.post(reverse("placement-round-submit", args=[drive_id, r1_id]), {}, format="json")
        assert sub_res.json()["data"]["result"]["result_released"] is False
        assert sub_res.json()["data"]["result"]["status"] == "result_pending"
        assert "score" not in sub_res.json()["data"]["result"]

        # Advance simulation clock +4 hours -> result releases & R2 unlocks!
        adv_res = api_client.post(
            reverse("placement-drive-advance-clock", args=[drive_id]),
            {"hours": 4},
            format="json",
        )
        assert adv_res.status_code == status.HTTP_200_OK
        rel_res = api_client.get(reverse("placement-round-result", args=[drive_id, r1_id])).json()["data"]
        assert rel_res["result_released"] is True
        assert rel_res["qualified"] is True
        assert adv_res.json()["data"]["rounds"][1]["status"] == "upcoming"

    def test_coding_sandbox_honesty_interview_sync_and_admin_controls(
        self, api_client: APIClient, user_a: User, admin_user: User
    ):
        ensure_default_catalogue_seeded()
        amazon = Company.objects.get(slug="amazon")
        coding_role = CompanyRole.objects.get(company=amazon, slug="software-engineer-coding")
        api_client.force_authenticate(user=user_a)

        # Normal candidate cannot call admin endpoints
        assert (
            api_client.get(reverse("placement-admin-stats")).status_code
            == status.HTTP_403_FORBIDDEN
        )

        drive_res = api_client.post(
            reverse("placement-drive-list-create"),
            {"company_id": str(amazon.id), "role_id": str(coding_role.id)},
            format="json",
        )
        drive_id = drive_res.json()["data"]["id"]
        r1_id, r2_id, r3_id = [r["id"] for r in drive_res.json()["data"]["rounds"]]

        # Pass Round 1
        api_client.post(reverse("placement-round-start", args=[drive_id, r1_id]))
        r1_items = api_client.get(
            reverse("placement-round-questions", args=[drive_id, r1_id])
        ).json()["data"]["items"]
        r1_ans = []
        for it in r1_items:
            q_obj = AssessmentQuestion.objects.get(id=it["question"]["id"])
            val = (
                {"text": q_obj.correct_answer.get("reference", "SELECT user_id, COUNT(*) FROM orders GROUP BY user_id HAVING COUNT(*) > 3;")}
                if q_obj.question_format in {"sql_query", "short_answer", "conceptual"}
                else q_obj.correct_answer
            )
            r1_ans.append({"question_id": str(q_obj.id), "selected_answer": val})
        api_client.post(
            reverse("placement-round-answers", args=[drive_id, r1_id]),
            {"answers": r1_ans},
            format="json",
        )
        assert (
            api_client.post(reverse("placement-round-submit", args=[drive_id, r1_id]), {}, format="json")
            .json()["data"]["result"]["qualified"]
            is True
        )

        # Start Coding Round 2 -> hidden test cases excluded & coding submission marks execution_unavailable cleanly
        api_client.post(reverse("placement-round-start", args=[drive_id, r2_id]))
        code_q_res = api_client.get(reverse("placement-round-questions", args=[drive_id, r2_id])).json()["data"]
        assert code_q_res["coding_sandbox"]["available"] is False
        first_code_q = code_q_res["items"][0]["question"]
        assert "hidden_test_cases" not in first_code_q["coding_spec"]

        code_sub = api_client.post(
            reverse("placement-round-coding-submit", args=[drive_id, r2_id]),
            {
                "question_id": first_code_q["id"],
                "language": "python",
                "source_code": "def first_unique_char(s: str) -> int:\n    return 0\n",
            },
            format="json",
        )
        assert code_sub.status_code == status.HTTP_201_CREATED
        assert code_sub.json()["data"]["execution_status"] == "execution_unavailable"

        # Submit Coding Round -> needs_review
        code_final = api_client.post(reverse("placement-round-submit", args=[drive_id, r2_id]), {}, format="json")
        assert code_final.json()["data"]["round"]["status"] == "needs_review"

        # Admin reviews flagged coding result & qualifies candidate -> unlocks Interview Round 3
        api_client.force_authenticate(user=admin_user)
        stats_res = api_client.get(reverse("placement-admin-stats"))
        assert stats_res.status_code == status.HTTP_200_OK
        assert len(stats_res.json()["data"]["flagged_results"]) >= 1
        result_id = stats_res.json()["data"]["flagged_results"][0]["result_id"]
        rev_res = api_client.post(
            reverse("placement-admin-result-review", args=[result_id]),
            {"qualified": True, "score": 85.0, "notes": "Clean O(N) Python solution verified."},
            format="json",
        )
        assert rev_res.status_code == status.HTTP_200_OK
        assert PlacementAuditEvent.objects.filter(action="admin.result.reviewed").exists()

        # Candidate starts Interview Round 3 -> creates linked Phase 3 InterviewSession & syncs Phase 5 Evaluation!
        api_client.force_authenticate(user=user_a)
        start_int_res = api_client.post(reverse("placement-round-start", args=[drive_id, r3_id]))
        assert start_int_res.status_code == status.HTTP_200_OK
        session_id = start_int_res.json()["data"]["interview_session_id"]
        assert session_id is not None

        sess = InterviewSession.objects.get(id=session_id)
        sess.status = InterviewSession.Status.COMPLETED
        sess.ended_at = timezone.now()
        sess.save(update_fields=["status", "ended_at"])
        InterviewEvaluation.objects.create(
            interview_session=sess,
            user=user_a,
            status=InterviewEvaluation.Status.COMPLETED,
            overall_score=82.0,
            rubric_version="v1-technical",
            executive_summary="Solid architectural trade-offs discussed.",
            strengths=[{"title": "Hash map complexity", "detail": "Clean O(N)", "turn_number": 1, "evidence": ""}],
            improvement_areas=[],
            total_questions=1,
            answered_questions=1,
            completed_at=timezone.now(),
        )

        report_res = api_client.get(reverse("placement-drive-results", args=[drive_id]))
        assert report_res.status_code == status.HTTP_200_OK
        rep = report_res.json()["data"]["final_report"]
        assert rep["outcome"] == "simulated_selection"
        assert rep["qualified_rounds"] == 3
        assert rep["interview_score"] == 82.0

    def test_josh_technology_group_variants_aptitude_sections_and_coding_run_honesty(
        self, api_client: APIClient, user_a: User
    ):
        from apps.placements.providers.docker_sandbox import DockerCodeExecutionProvider
        from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded

        ensure_default_catalogue_seeded()
        api_client.force_authenticate(user=user_a)

        # JTG + Zoho + Razorpay + Atlassian exist cleanly
        list_res = api_client.get(reverse("placement-company-list"))
        assert list_res.status_code == status.HTTP_200_OK
        names = {c["name"] for c in list_res.json()["data"]["companies"]}
        for company_name in ("Josh Technology Group", "Zoho", "Razorpay", "Atlassian"):
            assert company_name in names

        jtg = Company.objects.get(slug="josh-technology-group")
        detail_res = api_client.get(reverse("placement-company-detail", args=[jtg.id]))
        assert detail_res.status_code == status.HTTP_200_OK
        roles = {r["slug"]: r for r in detail_res.json()["data"]["roles"]}
        assert "sde-campus-5-stage" in roles
        assert "sde-extended-7-stage" in roles
        assert "frontend-fullstack-6-stage" in roles
        assert len(roles["sde-campus-5-stage"]["active_template"]["round_templates"]) == 5
        assert len(roles["sde-extended-7-stage"]["active_template"]["round_templates"]) == 7
        assert len(roles["frontend-fullstack-6-stage"]["active_template"]["round_templates"]) == 6
        assert (
            "Independent practice simulation based on publicly reported candidate experiences"
            in roles["sde-campus-5-stage"]["active_template"]["affiliation_disclaimer"]
        )

        # Create Extended 7-stage JTG drive -> Round 1 Aptitude spans categories
        ext_role = CompanyRole.objects.get(company=jtg, slug="sde-extended-7-stage")
        drive_res = api_client.post(
            reverse("placement-drive-list-create"),
            {"company_id": str(jtg.id), "role_id": str(ext_role.id)},
            format="json",
        )
        assert drive_res.status_code == status.HTTP_201_CREATED
        drive_data = drive_res.json()["data"]
        drive_id = drive_data["id"]
        assert len(drive_data["rounds"]) == 7
        assert api_client.post(reverse("placement-drive-start", args=[drive_id])).status_code == 200
        r1_id = drive_data["rounds"][0]["id"]
        assert api_client.post(reverse("placement-round-start", args=[drive_id, r1_id])).status_code == 200
        r1_qs = api_client.get(reverse("placement-round-questions", args=[drive_id, r1_id])).json()["data"]["items"]
        cats = {item["question"]["category"] for item in r1_qs}
        assert len(cats) >= 3  # spans quantitative, logical_reasoning, analytical_reasoning / verbal / data

        # Campus 5-stage JTG drive -> Coding round supports C/C++/Java/Python/JS & honest sandbox run
        campus_role = CompanyRole.objects.get(company=jtg, slug="sde-campus-5-stage")
        c_drive_res = api_client.post(
            reverse("placement-drive-list-create"),
            {"company_id": str(jtg.id), "role_id": str(campus_role.id)},
            format="json",
        )
        assert c_drive_res.status_code == status.HTTP_201_CREATED
        c_drive = c_drive_res.json()["data"]
        c_drive_id = c_drive["id"]
        api_client.post(reverse("placement-drive-start", args=[c_drive_id]))
        r1_jtg, r2_jtg, r3_jtg = c_drive["rounds"][0]["id"], c_drive["rounds"][1]["id"], c_drive["rounds"][2]["id"]

        for rid in (r1_jtg, r2_jtg):
            api_client.post(reverse("placement-round-start", args=[c_drive_id, rid]))
            q_payload = api_client.get(reverse("placement-round-questions", args=[c_drive_id, rid])).json()["data"]["items"]
            ans_batch = []
            for item in q_payload:
                q_obj = AssessmentQuestion.objects.get(id=item["question"]["id"])
                if q_obj.question_format in ("mcq", "code_output"):
                    sel = {"key": q_obj.correct_answer.get("key", "A")}
                else:
                    sel = {"text": q_obj.correct_answer.get("reference", "slow fast head null meet root left right")}
                ans_batch.append({"question_id": str(q_obj.id), "selected_answer": sel})
            api_client.post(
                reverse("placement-round-answers", args=[c_drive_id, rid]),
                {"answers": ans_batch},
                format="json",
            )
            api_client.post(reverse("placement-round-submit", args=[c_drive_id, rid]), {}, format="json")

        # Start Coding Round 3
        assert api_client.post(reverse("placement-round-start", args=[c_drive_id, r3_jtg])).status_code == 200
        code_payload = api_client.get(reverse("placement-round-questions", args=[c_drive_id, r3_jtg])).json()["data"]
        first_q = code_payload["items"][0]["question"]
        starter = first_q["coding_spec"].get("starter_code", {})
        for lang in ("c", "cpp", "java", "python", "javascript"):
            assert lang in first_q["coding_spec"].get("languages", [])
            assert lang in starter

        # Run sample tests endpoint reports exact sandbox availability without faking pass
        run_res = api_client.post(
            reverse("placement-round-coding-run", args=[c_drive_id, r3_jtg]),
            {"question_id": first_q["id"], "language": "cpp", "source_code": starter["cpp"]},
            format="json",
        )
        assert run_res.status_code == status.HTTP_200_OK
        docker_ok, _ = DockerCodeExecutionProvider().is_available()
        assert run_res.json()["data"]["available"] is docker_ok
        if not docker_ok:
            assert run_res.json()["data"]["status"] == "execution_unavailable"
            assert run_res.json()["data"]["test_results"] == []

        # Submit C solution cleanly
        sub_c = api_client.post(
            reverse("placement-round-coding-submit", args=[c_drive_id, r3_jtg]),
            {"question_id": first_q["id"], "language": "c", "source_code": starter["c"]},
            format="json",
        )
        assert sub_c.status_code == status.HTTP_201_CREATED
        assert sub_c.json()["data"]["language"] == "c"

    def test_docker_sandbox_security_flags_languages_and_edge_cases(self, monkeypatch, settings):
        import subprocess
        from apps.placements.providers.docker_sandbox import DockerCodeExecutionProvider

        settings.CODE_RUNNER_ENABLED = True
        settings.CODE_RUNNER_IMAGE = "interviewx-code-runner:latest"
        monkeypatch.setattr("shutil.which", lambda name: "/usr/bin/docker" if name == "docker" else None)

        provider = DockerCodeExecutionProvider()
        captured_cmds: list[list[str]] = []

        # 1) Compile error on invalid C syntax -> compile_error status & no runtime loop
        def fake_run_compile_error(cmd, **kwargs):
            captured_cmds.append(cmd)
            if cmd[:3] == ["/usr/bin/docker", "image", "inspect"]:
                return subprocess.CompletedProcess(cmd, 0, stdout="[]", stderr="")
            return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="/work/main.c:1:1: error: expected ';'")

        monkeypatch.setattr(subprocess, "run", fake_run_compile_error)
        res_ce = provider.execute_submission(
            language="c",
            source_code="int main() { return 0 ",
            test_cases=[{"stdin": "1", "expected_output": "1", "is_hidden": False}],
        )
        assert res_ce.status == "compilation_error"
        assert "expected ';'" in res_ce.compile_error

        # Verify strict Docker security flags on execution call
        exec_cmd = [c for c in captured_cmds if c[:2] == ["/usr/bin/docker", "run"]][0]
        assert "--network=none" in exec_cmd
        assert "--read-only" in exec_cmd
        assert "65534:65534" in exec_cmd
        assert "--cap-drop" in exec_cmd and "ALL" in exec_cmd
        assert "no-new-privileges:true" in exec_cmd
        assert "--pids-limit" in exec_cmd
        assert "--memory-swap" in exec_cmd
        assert "--privileged" not in exec_cmd
        assert not any("docker.sock" in part for part in exec_cmd)

        # 2) Valid pass + runtime error + timeout + excessive output + hidden masking across languages
        for lang in ("c", "cpp", "java", "python", "javascript"):
            def make_fake(mode):
                def _runner(cmd, **kwargs):
                    if cmd[:3] == ["/usr/bin/docker", "image", "inspect"]:
                        return subprocess.CompletedProcess(cmd, 0, stdout="[]", stderr="")
                    if "gcc" in cmd or "g++" in cmd or "javac" in cmd:
                        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
                    if mode == "pass":
                        return subprocess.CompletedProcess(cmd, 0, stdout="42\n", stderr="")
                    if mode == "wrong":
                        return subprocess.CompletedProcess(cmd, 0, stdout="99\n", stderr="")
                    if mode == "runtime_err":
                        return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="ZeroDivisionError")
                    if mode == "oom":
                        return subprocess.CompletedProcess(cmd, 137, stdout="", stderr="Killed")
                    if mode == "excessive":
                        return subprocess.CompletedProcess(cmd, 0, stdout="X" * 9000, stderr="")
                    raise subprocess.TimeoutExpired(cmd, 3.0)
                return _runner

            monkeypatch.setattr(subprocess, "run", make_fake("pass"))
            ok_res = provider.execute_submission(
                language=lang,
                source_code="// sample",
                test_cases=[
                    {"stdin": "a", "expected_output": "42", "is_hidden": False},
                    {"stdin": "secret", "expected_output": "42", "is_hidden": True},
                ],
            )
            assert ok_res.status == "accepted"
            assert ok_res.test_results[1]["input"] == "[Hidden test case]"
            assert ok_res.test_results[1]["expected_output"] == "[Hidden]"

        monkeypatch.setattr(subprocess, "run", make_fake("wrong"))
        wa_res = provider.execute_submission(
            language="python",
            source_code="print(99)",
            test_cases=[{"stdin": "", "expected_output": "42", "is_hidden": False}],
        )
        assert wa_res.status == "wrong_answer"

        monkeypatch.setattr(subprocess, "run", make_fake("runtime_err"))
        rt_res = provider.execute_submission(
            language="python",
            source_code="1/0",
            test_cases=[{"stdin": "", "expected_output": "42", "is_hidden": False}],
        )
        assert rt_res.status == "runtime_error"
        assert "ZeroDivisionError" in rt_res.test_results[0]["error"]

        monkeypatch.setattr(subprocess, "run", make_fake("oom"))
        oom_res = provider.execute_submission(
            language="python",
            source_code="x = 'a' * 10**9",
            test_cases=[{"stdin": "", "expected_output": "42", "is_hidden": False}],
        )
        assert oom_res.status == "memory_limit_exceeded"

        monkeypatch.setattr(subprocess, "run", make_fake("excessive"))
        ex_res = provider.execute_submission(
            language="javascript",
            source_code="console.log('X'.repeat(9000))",
            test_cases=[{"stdin": "", "expected_output": "42", "is_hidden": False}],
        )
        assert ex_res.status == "runtime_error"
        assert "Excessive output" in ex_res.test_results[0]["error"]

        monkeypatch.setattr(subprocess, "run", make_fake("timeout"))
        to_res = provider.execute_submission(
            language="cpp",
            source_code="while(1);",
            test_cases=[{"stdin": "", "expected_output": "42", "is_hidden": False}],
        )
        assert to_res.status == "time_limit_exceeded"
        assert to_res.test_results[0]["timed_out"] is True
