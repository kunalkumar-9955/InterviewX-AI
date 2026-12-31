"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, History } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlacementDriveSummary, PlacementHistorySummary } from "@/types/placements";

export function PlacementHistoryPanel({
  drives,
  summary,
}: {
  drives: PlacementDriveSummary[];
  summary: PlacementHistorySummary;
}) {
  return (
    <div className="space-y-5" data-testid="placement-history-panel">
      <div className="grid gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Drives</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{summary.total_drives}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Completed Drives</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{summary.completed_drives}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Simulated Selections</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {summary.simulated_selections}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Average Score</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.average_overall_percentage !== null
                ? `${summary.average_overall_percentage}%`
                : "N/A"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <CardTitle>Placement Drive History ({drives.length})</CardTitle>
          </div>
          <CardDescription>
            Inspect round progress or view final reports for past and active placement simulations.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {drives.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/35 p-8 text-center text-sm text-muted-foreground">
              No placement simulations recorded yet.
            </div>
          ) : (
            drives.map((d) => (
              <div
                key={d.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-muted/35 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {d.company_name} &mdash; {d.role_title}
                    </span>
                    <Badge variant="outline" className="capitalize">
                      {d.status.replace(/_/g, " ")}
                    </Badge>
                    <Badge
                      variant={
                        d.final_outcome === "simulated_selection"
                          ? "success"
                          : d.final_outcome === "not_selected"
                            ? "destructive"
                            : "secondary"
                      }
                      className="capitalize"
                    >
                      {d.final_outcome.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Mode: {d.schedule_mode.replace(/_/g, " ")} &bull; Template v{d.template_version}{" "}
                    &bull; Created {new Date(d.created_at).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/placements/${d.id}/overview`}>Overview</Link>
                  </Button>
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`/placements/${d.id}/results`}>
                      Report
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
