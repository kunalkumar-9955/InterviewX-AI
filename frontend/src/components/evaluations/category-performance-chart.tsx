"use client";

import React from "react";
import { BarChart3 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CategoryScoreEntry, ScoringRubric } from "@/types/evaluation";

interface CategoryPerformanceChartProps {
  categoryScores: Record<string, CategoryScoreEntry>;
  rubric: ScoringRubric;
  scoreLabel: string;
}

function barColor(score: number): string {
  if (score >= 80) return "bg-emerald-500";
  if (score >= 60) return "bg-sky-500";
  if (score >= 40) return "bg-amber-500";
  return "bg-red-500";
}

export function CategoryPerformanceChart({
  categoryScores,
  rubric,
  scoreLabel,
}: CategoryPerformanceChartProps) {
  const entries = Object.entries(categoryScores);

  return (
    <Card className="bg-slate-900/60" data-testid="category-performance-chart">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <CardTitle>Category-Wise Performance</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{rubric.rubric_version}</Badge>
            <Badge variant="secondary">{scoreLabel}</Badge>
          </div>
        </div>
        <CardDescription>{rubric.description}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {entries.length === 0 ? (
          <p className="text-sm text-slate-400">No category scores recorded yet.</p>
        ) : (
          entries.map(([key, entry]) => {
            const hasScore = entry.applicable && entry.score !== null;
            const pct = hasScore ? Math.max(0, Math.min(100, entry.score as number)) : 0;

            return (
              <div
                key={key}
                className="space-y-2 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-100">{entry.label}</span>
                    <Badge variant="outline" className="text-[11px]">
                      Weight {entry.weight}%
                    </Badge>
                  </div>

                  {hasScore ? (
                    <span className="text-sm font-semibold text-slate-100">
                      {entry.score?.toFixed(1)} / 100
                    </span>
                  ) : (
                    <Badge variant="secondary" className="text-[11px]">
                      Not Applicable
                    </Badge>
                  )}
                </div>

                {hasScore ? (
                  <div
                    role="progressbar"
                    aria-label={`${entry.label} score`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(pct)}
                    className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${barColor(pct)}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                ) : null}

                <p className="text-xs leading-relaxed text-slate-400">{entry.rationale}</p>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
