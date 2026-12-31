"use client";

import React from "react";
import Link from "next/link";
import { Award, CheckCircle2, Info, Sparkles, XCircle } from "lucide-react";

import { PreparationPanel } from "@/components/placements/preparation-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlacementFinalReport } from "@/types/placements";

export function FinalPlacementReportCard({ report }: { report: PlacementFinalReport }) {
  const outcomeBadge =
    report.outcome === "simulated_selection"
      ? { label: "Simulated Selection", variant: "success" as const }
      : report.outcome === "not_selected"
        ? { label: "Not Selected (Simulation)", variant: "destructive" as const }
        : report.outcome === "awaiting_results"
          ? { label: "Awaiting Scheduled Results", variant: "warning" as const }
          : { label: report.outcome.replace(/_/g, " "), variant: "secondary" as const };

  return (
    <div className="space-y-6" data-testid="final-placement-report">
      <div
        role="note"
        className="flex items-start gap-2 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5 text-xs text-foreground/85"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
        <span>{report.disclaimer}</span>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <CardTitle>
                {report.company_name} &mdash; {report.role_title} Final Report
              </CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline">Template v{report.template_version}</Badge>
              <Badge variant={outcomeBadge.variant}>{outcomeBadge.label}</Badge>
            </div>
          </div>
          <CardDescription>
            Qualified {report.qualified_rounds} / {report.total_rounds} rounds (completed{" "}
            {report.completed_rounds}, unsuccessful {report.unsuccessful_rounds}).
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-border bg-muted/35 p-3.5">
              <p className="text-xs text-muted-foreground">Overall Percentage</p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {report.overall_percentage !== null ? `${report.overall_percentage}%` : "N/A"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/35 p-3.5">
              <p className="text-xs text-muted-foreground">Aptitude Score</p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {report.aptitude_score !== null ? `${report.aptitude_score}%` : "N/A"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/35 p-3.5">
              <p className="text-xs text-muted-foreground">Technical Test</p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {report.technical_score !== null ? `${report.technical_score}%` : "N/A"}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/35 p-3.5">
              <p className="text-xs text-muted-foreground">Interview Evaluation</p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {report.interview_score !== null ? `${report.interview_score}%` : "N/A"}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs">
              <p className="mb-1.5 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Strengths ({report.strengths.length})
              </p>
              {report.strengths.length > 0 ? (
                <ul className="list-disc space-y-1 pl-4 text-foreground/90">
                  {report.strengths.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">None recorded yet.</p>
              )}
            </div>

            <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs">
              <p className="mb-1.5 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Weaknesses / Gaps ({report.weaknesses.length})
              </p>
              {report.weaknesses.length > 0 ? (
                <ul className="list-disc space-y-1 pl-4 text-foreground/90">
                  {report.weaknesses.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">No weak areas recorded.</p>
              )}
            </div>
          </div>

          {report.suggested_next_simulation?.company_id ? (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/35 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Suggested Next Simulation: {report.suggested_next_simulation.company_name} (
                  {report.suggested_next_simulation.role_title})
                </p>
                <p className="text-muted-foreground">{report.suggested_next_simulation.reason}</p>
              </div>
              <Button asChild size="sm" variant="outline" className="shrink-0">
                <Link
                  href={`/placements/companies/${report.suggested_next_simulation.company_id}`}
                >
                  Explore Company
                </Link>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <PreparationPanel
        plan={report.preparation_plan}
        topics={report.recommended_study_topics}
      />
    </div>
  );
}
