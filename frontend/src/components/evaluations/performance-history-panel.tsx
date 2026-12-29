"use client";

import React from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus, TrendingUp } from "lucide-react";

import { INTERVIEW_TYPE_LABELS } from "@/components/interviews/interview-badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HistoricalPerformanceSummary, InterviewEvaluationSummary } from "@/types/evaluation";

interface PerformanceHistoryPanelProps {
  evaluations: InterviewEvaluationSummary[];
  historySummary: HistoricalPerformanceSummary;
}

function DeltaChip({ value }: { value: number | null }) {
  if (value === null) return <span className="text-xs text-slate-500">N/A</span>;
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-400">
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />+{value.toFixed(1)}
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-400">
        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
        {value.toFixed(1)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-400">
      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      0.0
    </span>
  );
}

export function PerformanceHistoryPanel({
  evaluations,
  historySummary,
}: PerformanceHistoryPanelProps) {
  return (
    <Card className="bg-slate-900/60" data-testid="performance-history-panel">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <CardTitle>Historical Performance &amp; Trends</CardTitle>
          </div>
          {historySummary.comparable_rubric_version ? (
            <Badge variant="outline">{historySummary.comparable_rubric_version}</Badge>
          ) : null}
        </div>
        <CardDescription>
          {historySummary.trend_note ||
            "Track verified progress across completed interviews sharing the same scoring rubric."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-xs text-slate-400">Evaluated Interviews</p>
            <p className="mt-1 text-xl font-semibold text-slate-100">
              {historySummary.total_completed_evaluations}
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-xs text-slate-400">Compatible Average Score</p>
            <p className="mt-1 text-xl font-semibold text-slate-100">
              {historySummary.average_score !== null
                ? `${historySummary.average_score.toFixed(1)} / 100`
                : "Pending"}
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-xs text-slate-400">Latest Compatible Change</p>
            <div className="mt-1.5">
              {historySummary.trend_available ? (
                <DeltaChip value={historySummary.score_delta} />
              ) : (
                <span className="text-xs text-slate-500">Requires 2+ matching rubrics</span>
              )}
            </div>
          </div>
        </div>

        {historySummary.trend_available && historySummary.category_trends.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Category Trends ({historySummary.comparable_rubric_version})
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {historySummary.category_trends.map((trend) => (
                <div
                  key={trend.dimension}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-slate-200">{trend.label}</p>
                    <p className="text-[11px] text-slate-400">
                      Latest: {trend.latest_score.toFixed(1)}
                    </p>
                  </div>
                  <DeltaChip value={trend.delta_from_previous} />
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {(historySummary.repeated_weaknesses.length > 0 ||
          historySummary.recommended_future_focus.length > 0) && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Recurring Focus Areas
              </p>
              {historySummary.repeated_weaknesses.length > 0 ? (
                <ul className="space-y-1 text-xs text-slate-300">
                  {historySummary.repeated_weaknesses.map((w, i) => (
                    <li key={i} className="flex items-center justify-between gap-2">
                      <span>{w.title}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {w.occurrences}x
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">None detected yet.</p>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Recommended Next Focus
              </p>
              {historySummary.recommended_future_focus.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {historySummary.recommended_future_focus.map((topic, i) => (
                    <Badge key={i} variant="secondary" className="text-xs">
                      {topic}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Complete an evaluated interview first.</p>
              )}
            </div>
          </div>
        )}

        {evaluations.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recent Evaluation Reports
            </p>
            <div className="space-y-2">
              {evaluations.slice(0, 5).map((ev) => (
                <Link
                  key={ev.id}
                  href={`/interviews/${ev.interview_session_id}/results`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs transition-colors hover:border-slate-700 hover:bg-slate-900/70"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-100">{ev.target_role}</span>
                    <Badge variant="outline">{INTERVIEW_TYPE_LABELS[ev.interview_type]}</Badge>
                    <Badge
                      variant={
                        ev.status === "completed"
                          ? "success"
                          : ev.status === "failed"
                            ? "destructive"
                            : "secondary"
                      }
                      className="capitalize"
                    >
                      {ev.status.replace("_", " ")}
                    </Badge>
                  </div>
                  <span className="font-semibold text-sky-300">
                    {ev.overall_score !== null ? `${ev.overall_score.toFixed(1)} / 100` : "No score"}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
