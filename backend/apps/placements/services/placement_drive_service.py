from typing import Any

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.placements.models import (
    CompanyRecruitmentTemplate,
    PlacementAuditEvent,
    PlacementDrive,
    PlacementRegistration,
    PlacementRound,
)
from apps.placements.services.catalogue_seed import ensure_default_catalogue_seeded
from apps.placements.services.company_template_service import build_template_snapshot
from apps.placements.services.eligibility_service import evaluate_candidate_eligibility
from apps.placements.services.schedule_service import compute_round_schedule


class PlacementDriveError(Exception):
    """Domain error for invalid placement drive state or configuration."""


class DuplicateActiveDriveError(PlacementDriveError):
    """Raised when candidate already has an active drive for the same company and role."""


def create_placement_drive(
    *,
    user,
    company_id,
    role_id,
    template_id=None,
    resume=None,
    schedule_mode: str = PlacementDrive.ScheduleMode.ACCELERATED,
    candidate_eligibility_input: dict[str, Any] | None = None,
    practice_override: bool = False,
    allow_duplicate_active: bool = False,
    user_timezone: str = "UTC",
    custom_schedules: list[dict[str, Any]] | None = None,
) -> PlacementDrive:
    """Create a placement drive with frozen template snapshot, eligibility check, and scheduled rounds."""
    ensure_default_catalogue_seeded()

    tpl_qs = (
        CompanyRecruitmentTemplate.objects.filter(
            company_id=company_id,
            role_id=role_id,
            is_active=True,
            company__is_active=True,
            role__is_active=True,
        )
        .select_related("company", "role")
        .prefetch_related("round_templates")
    )
    if template_id:
        tpl_qs = tpl_qs.filter(id=template_id)
    template = tpl_qs.order_by("-created_at").first()
    if template is None:
        raise PlacementDriveError("Selected company, role, or recruitment template is not active.")

    round_templates = list(template.round_templates.order_by("round_number"))
    if not round_templates:
        raise PlacementDriveError("Recruitment template has no configured rounds.")

    eligibility_status, eligibility_details = evaluate_candidate_eligibility(
        user=user,
        template=template,
        candidate_input=candidate_eligibility_input,
        resume=resume,
        practice_override=practice_override,
    )

    snapshot = build_template_snapshot(template)
    schedule_items = compute_round_schedule(
        schedule_mode=schedule_mode,
        round_templates=round_templates,
        custom_schedules=custom_schedules,
    )
    sched_by_num = {s["round_number"]: s for s in schedule_items}

    active_statuses = [
        PlacementDrive.Status.DRAFT,
        PlacementDrive.Status.SCHEDULED,
        PlacementDrive.Status.REGISTRATION_OPEN,
        PlacementDrive.Status.REGISTERED,
        PlacementDrive.Status.READY,
        PlacementDrive.Status.IN_PROGRESS,
    ]

    try:
        with transaction.atomic():
            if not allow_duplicate_active and PlacementDrive.objects.filter(
                user=user,
                company=template.company,
                role=template.role,
                status__in=active_statuses,
            ).exists():
                raise DuplicateActiveDriveError(
                    f"You already have an active placement simulation for {template.company.name} — {template.role.title}."
                )

            now = timezone.now()
            drive = PlacementDrive.objects.create(
                user=user,
                company=template.company,
                role=template.role,
                template=template,
                resume=resume,
                template_version=template.version,
                template_snapshot=snapshot,
                schedule_mode=schedule_mode,
                status=PlacementDrive.Status.READY,
                current_round_number=1,
                allow_duplicate_active=allow_duplicate_active,
                eligibility_status=eligibility_status,
                eligibility_details=eligibility_details,
                candidate_eligibility_input=candidate_eligibility_input or {},
                user_timezone=user_timezone or "UTC",
                final_outcome=PlacementDrive.FinalOutcome.PENDING,
                registered_at=now,
            )

            PlacementRegistration.objects.create(
                drive=drive,
                user=user,
                registered_at=now,
                eligibility_snapshot=eligibility_details,
                accepted_simulation_terms=True,
            )

            for idx, rt in enumerate(round_templates):
                sch = sched_by_num[rt.round_number]
                PlacementRound.objects.create(
                    drive=drive,
                    round_template=rt,
                    round_number=rt.round_number,
                    name=rt.name,
                    round_type=rt.round_type,
                    topics=rt.topics,
                    difficulty=rt.difficulty,
                    duration_minutes=rt.duration_minutes,
                    question_count=rt.question_count,
                    max_marks=rt.max_marks,
                    passing_percentage=rt.passing_percentage,
                    section_thresholds=rt.section_thresholds,
                    negative_marking_ratio=rt.negative_marking_ratio,
                    preparation_guidance=rt.preparation_guidance,
                    configuration_snapshot={
                        "interview_type": rt.interview_type,
                        "persona": rt.persona,
                        "company_name": template.company.name,
                        "role_title": template.role.title,
                    },
                    scheduled_start_at=sch["scheduled_start_at"],
                    scheduled_end_at=sch["scheduled_end_at"],
                    result_release_at=sch["result_release_at"],
                    status=PlacementRound.Status.UPCOMING if idx == 0 else PlacementRound.Status.LOCKED,
                )

            PlacementAuditEvent.objects.create(
                actor=user,
                drive=drive,
                company=template.company,
                action="drive.created",
                details={
                    "role": template.role.title,
                    "template_version": template.version,
                    "schedule_mode": schedule_mode,
                    "eligibility_status": eligibility_status,
                },
            )
    except IntegrityError as exc:
        raise DuplicateActiveDriveError(
            "An active simulation already exists for this company and role."
        ) from exc

    return PlacementDrive.objects.select_related("company", "role", "template", "resume").prefetch_related(
        "rounds"
    ).get(id=drive.id)


def start_placement_drive(drive_id, user) -> PlacementDrive:
    """Activate a scheduled/ready placement drive and unlock Round 1."""
    with transaction.atomic():
        drive = PlacementDrive.objects.select_for_update().get(id=drive_id, user=user)
        if drive.status in {
            PlacementDrive.Status.COMPLETED,
            PlacementDrive.Status.REJECTED,
            PlacementDrive.Status.CANCELLED,
        }:
            raise PlacementDriveError(f"Cannot start a drive in '{drive.status}' status.")
        if drive.status != PlacementDrive.Status.IN_PROGRESS:
            drive.status = PlacementDrive.Status.IN_PROGRESS
            drive.started_at = drive.started_at or timezone.now()
            drive.final_outcome = PlacementDrive.FinalOutcome.IN_PROGRESS
            drive.current_round_number = drive.current_round_number or 1
            drive.save(
                update_fields=[
                    "status",
                    "started_at",
                    "final_outcome",
                    "current_round_number",
                    "updated_at",
                ]
            )
            first_round = drive.rounds.order_by("round_number").first()
            if first_round and first_round.status == PlacementRound.Status.LOCKED:
                first_round.status = PlacementRound.Status.UPCOMING
                first_round.save(update_fields=["status", "updated_at"])
            PlacementAuditEvent.objects.create(
                actor=user,
                drive=drive,
                company=drive.company,
                action="drive.started",
                details={"schedule_mode": drive.schedule_mode},
            )
    return PlacementDrive.objects.select_related("company", "role", "template", "resume").prefetch_related(
        "rounds__round_result"
    ).get(id=drive.id)


def cancel_placement_drive(drive_id, user) -> PlacementDrive:
    """Withdraw/cancel a non-completed placement drive cleanly."""
    with transaction.atomic():
        drive = PlacementDrive.objects.select_for_update().get(id=drive_id, user=user)
        if drive.status == PlacementDrive.Status.COMPLETED:
            raise PlacementDriveError("Completed placement drives cannot be cancelled.")
        drive.status = PlacementDrive.Status.CANCELLED
        drive.final_outcome = PlacementDrive.FinalOutcome.WITHDRAWN
        drive.ended_at = timezone.now()
        drive.save(update_fields=["status", "final_outcome", "ended_at", "updated_at"])
        drive.rounds.exclude(
            status__in=[
                PlacementRound.Status.QUALIFIED,
                PlacementRound.Status.NOT_QUALIFIED,
            ]
        ).update(status=PlacementRound.Status.CANCELLED)
    return drive
