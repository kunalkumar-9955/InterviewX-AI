"use client";

import React from "react";
import { Calendar, FastForward } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlacementDriveDetail } from "@/types/placements";

interface PlacementScheduleProps {
  drive: PlacementDriveDetail;
  onAdvanceClock: (hours: number) => void;
  isAdvancingClock: boolean;
}

export function PlacementSchedule({
  drive,
  onAdvanceClock,
  isAdvancingClock,
}: PlacementScheduleProps) {
  const modeLabel =
    drive.schedule_mode === "accelerated_practice"
      ? "Accelerated Practice (Immediate Results)"
      : drive.schedule_mode === "multi_day_simulation"
        ? "Multi-Day Simulation (Timed Result Releases)"
        : "Custom Schedule";

  return (
    <Card className="bg-slate-900/60">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <CardTitle className="text-base">Simulation Schedule &amp; Clock</CardTitle>
          </div>
          <Badge variant="outline">{modeLabel}</Badge>
        </div>
        <CardDescription className="text-xs">
          Simulated timestamps are computed in UTC and rendered in your local browser timezone.
          Effective simulation clock:{" "}
          <span className="font-medium text-slate-200">
            {new Date(drive.effective_now).toLocaleString()}
          </span>
        </CardDescription>
      </CardHeader>

      {drive.schedule_mode !== "accelerated_practice" ? (
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-0">
          <p className="text-xs text-slate-400">
            Waiting for a scheduled announcement? Advance the simulation clock for testing.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isAdvancingClock}
              onClick={() => onAdvanceClock(3)}
            >
              <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
              +3 Hours
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isAdvancingClock}
              onClick={() => onAdvanceClock(24)}
            >
              <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
              +1 Day
            </Button>
          </div>
        </CardContent>
      ) : null}
    </Card>
  );
}
