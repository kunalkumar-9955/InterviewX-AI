"use client";

import React from "react";
import { AlertTriangle, Clock, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlacementRound } from "@/types/placements";

export function RoundInstructions({ round }: { round: PlacementRound }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">
            Round {round.round_number} Rules &mdash; {round.name}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="outline" className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {round.duration_minutes} min
            </Badge>
            <Badge variant="secondary">Pass &ge; {round.passing_percentage}%</Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 text-xs text-muted-foreground">
        <p className="flex items-start gap-2 text-foreground/85">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>
            Answers auto-save periodically and cannot be modified after submission or server timer
            expiration.
          </span>
        </p>
        {round.negative_marking_ratio > 0 ? (
          <p className="flex items-start gap-2 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              Negative marking applies: incorrect answers deduct{" "}
              {round.negative_marking_ratio * 100}% of question marks.
            </span>
          </p>
        ) : null}
        {round.preparation_guidance ? <p>{round.preparation_guidance}</p> : null}
      </CardContent>
    </Card>
  );
}
