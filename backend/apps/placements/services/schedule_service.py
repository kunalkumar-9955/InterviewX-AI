from datetime import datetime, timedelta
from typing import Any

from django.utils import timezone
from django.utils.dateparse import parse_datetime

from apps.placements.models import PlacementDrive, PlacementRound


def compute_round_schedule(
    *,
    schedule_mode: str,
    round_templates: list[Any],
    base_time: datetime | None = None,
    custom_schedules: list[dict[str, Any]] | None = None,
) -> list[dict[str, datetime]]:
    """Calculate UTC start, end, and result announcement timestamps for every round."""
    anchor = base_time or timezone.now()
    custom_by_num = {
        int(item["round_number"]): item
        for item in (custom_schedules or [])
        if "round_number" in item
    }

    computed: list[dict[str, datetime]] = []
    running_cursor = anchor

    for rt in sorted(round_templates, key=lambda r: r.round_number):
        duration = timedelta(minutes=max(5, int(rt.duration_minutes)))
        if schedule_mode == PlacementDrive.ScheduleMode.CUSTOM and rt.round_number in custom_by_num:
            c = custom_by_num[rt.round_number]
            start_dt = parse_datetime(str(c["scheduled_start_at"])) or running_cursor
            if timezone.is_naive(start_dt):
                start_dt = timezone.make_aware(start_dt, timezone.utc)
            end_dt = parse_datetime(str(c.get("scheduled_end_at") or "")) or (start_dt + duration)
            if timezone.is_naive(end_dt):
                end_dt = timezone.make_aware(end_dt, timezone.utc)
            rel_dt = parse_datetime(str(c.get("result_release_at") or "")) or end_dt
            if timezone.is_naive(rel_dt):
                rel_dt = timezone.make_aware(rel_dt, timezone.utc)
            running_cursor = rel_dt
        elif schedule_mode == PlacementDrive.ScheduleMode.MULTI_DAY:
            start_dt = anchor + timedelta(days=int(rt.day_offset))
            end_dt = start_dt + duration
            rel_dt = end_dt + timedelta(minutes=int(rt.result_delay_minutes or 0))
        else:
            # Accelerated Practice: consecutive immediate execution and instant results
            start_dt = running_cursor
            end_dt = start_dt + duration
            rel_dt = start_dt  # release immediately upon round submission in accelerated mode
            running_cursor = start_dt

        computed.append(
            {
                "round_number": rt.round_number,
                "scheduled_start_at": start_dt,
                "scheduled_end_at": end_dt,
                "result_release_at": rel_dt,
            }
        )
    return computed


def advance_simulation_clock(drive: PlacementDrive, *, hours: float = 0.0, minutes: int = 0) -> PlacementDrive:
    """Advance the simulation clock offset (in minutes) without altering real audit timestamps."""
    delta_minutes = int(round(hours * 60)) + int(minutes)
    drive.simulated_clock_offset_minutes += max(0, delta_minutes)
    drive.save(update_fields=["simulated_clock_offset_minutes", "updated_at"])
    return drive


def is_round_result_announced(placement_round: PlacementRound, drive: PlacementDrive) -> bool:
    """Return True if the effective simulation clock has reached the scheduled announcement time."""
    if drive.schedule_mode == PlacementDrive.ScheduleMode.ACCELERATED:
        return True
    release_at = placement_round.result_release_at
    if release_at is None:
        return True
    return drive.effective_now() >= release_at
