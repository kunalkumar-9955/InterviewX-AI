"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, Lock, PlayCircle, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PlacementRound, RoundStatus } from "@/types/placements";

interface PlacementRoundTimelineProps {
  driveId: string;
  rounds: PlacementRound[];
  userTimezone: string;
  onStartRound?: (roundId: string) => void;
  isStartingRoundId?: string | null;
}

const STATUS_BADGE: Record<
  RoundStatus,
  { label: string; variant: "default" | "secondary" | "outline" | "success" | "warning" | "destructive" }
> = {
  locked: { label: "Locked", variant: "secondary" },
  upcoming: { label: "Unlocked", variant: "default" },
  in_progress: { label: "In Progress", variant: "warning" },
  submitted: { label: "Submitted", variant: "secondary" },
  result_pending: { label: "Result Pending", variant: "warning" },
  qualified: { label: "Qualified", variant: "success" },
  not_qualified: { label: "Not Qualified", variant: "destructive" },
  needs_review: { label: "Needs Review", variant: "warning" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

function formatLocalDateTime(iso: string | null): string {
  if (!iso) return "Immediate";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PlacementRoundTimeline({
  driveId,
  rounds,
  onStartRound,
  isStartingRoundId,
}: PlacementRoundTimelineProps) {
  return (
    <div className="space-y-3" data-testid="placement-round-timeline">
      {rounds.map((round) => {
        const st = STATUS_BADGE[round.status] || { label: round.status, variant: "outline" as const };
        const canEnter = round.status === "upcoming" || round.status === "in_progress";
        const canInspectResult =
          round.status === "qualified" ||
          round.status === "not_qualified" ||
          round.status === "result_pending" ||
          round.status === "needs_review" ||
          round.status === "submitted";

        return (
          <div
            key={round.id}
            data-testid={`placement-round-card-${round.round_number}`}
            className="flex flex-col gap-3 rounded-xl border border-border bg-muted/35 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {round.status === "qualified" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : round.status === "not_qualified" ? (
                  <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden="true" />
                ) : round.status === "locked" ? (
                  <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <PlayCircle className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                )}

                <span className="text-sm font-semibold text-foreground">
                  Round {round.round_number}: {round.name}
                </span>
                <Badge variant={st.variant}>{st.label}</Badge>
                <Badge variant="outline" className="capitalize text-[11px]">
                  {round.difficulty}
                </Badge>
              </div>

              <p className="text-xs text-muted-foreground">
                Topics: <span className="text-foreground/90">{round.topics.join(", ") || "General"}</span>
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {round.duration_minutes} min &bull; {round.question_count} Qs &bull; Max{" "}
                  {round.max_marks} marks &bull; Pass &ge; {round.passing_percentage}%
                </span>
                {round.negative_marking_ratio > 0 ? (
                  <span className="text-amber-700 dark:text-amber-300">
                    Negative marking: -{round.negative_marking_ratio * 100}%
                  </span>
                ) : null}
                <span>
                  Simulated slot: {formatLocalDateTime(round.scheduled_start_at)} (results:{" "}
                  {formatLocalDateTime(round.result_release_at)})
                </span>
              </div>

              {round.preparation_guidance ? (
                <p className="text-[11px] text-muted-foreground">{round.preparation_guidance}</p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {canEnter ? (
                onStartRound && round.status === "upcoming" ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isStartingRoundId === round.id}
                    onClick={() => onStartRound(round.id)}
                  >
                    {isStartingRoundId === round.id ? "Starting..." : "Start Round"}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button asChild size="sm">
                    <Link href={`/placements/${driveId}/round/${round.id}`}>
                      Continue Round
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                )
              ) : canInspectResult ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={`/placements/${driveId}/round/${round.id}`}>
                    View Round Details
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
