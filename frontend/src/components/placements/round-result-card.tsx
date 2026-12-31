"use client";

import React from "react";
import { CheckCircle2, Clock, ShieldAlert, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RoundResultPayload } from "@/types/placements";

export function RoundResultCard({ result }: { result: RoundResultPayload }) {
  if (!result.result_released) {
    return (
      <Card data-testid="round-result-pending">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <CardTitle>
              Round {result.round_number}: {result.name} &mdash; Result Pending
            </CardTitle>
          </div>
          <CardDescription>{result.message}</CardDescription>
        </CardHeader>
        {result.result_release_at ? (
          <CardContent className="text-xs text-muted-foreground">
            Scheduled announcement: {new Date(result.result_release_at).toLocaleString()}
          </CardContent>
        ) : null}
      </Card>
    );
  }

  return (
    <Card data-testid="round-result-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {result.qualified === true ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : result.qualified === false ? (
              <XCircle className="h-5 w-5 text-red-600 dark:text-red-400" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            )}
            <CardTitle>
              Round {result.round_number}: {result.name} Result
            </CardTitle>
          </div>
          <Badge
            variant={
              result.qualified === true
                ? "success"
                : result.qualified === false
                  ? "destructive"
                  : "warning"
            }
          >
            {result.qualified === true
              ? "Qualified"
              : result.qualified === false
                ? "Not Qualified"
                : "Needs Review"}
          </Badge>
        </div>
        <CardDescription>{result.feedback}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-border bg-muted/35 p-3">
            <p className="text-xs text-muted-foreground">Score</p>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {result.score !== null && result.score !== undefined
                ? `${result.score} / ${result.max_marks}`
                : "N/A"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/35 p-3">
            <p className="text-xs text-muted-foreground">Percentage</p>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {result.percentage !== null && result.percentage !== undefined
                ? `${result.percentage}%`
                : "Pending"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/35 p-3">
            <p className="text-xs text-muted-foreground">Correct / Incorrect</p>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {result.correct_count ?? 0} / {result.incorrect_count ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/35 p-3">
            <p className="text-xs text-muted-foreground">Threshold</p>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {result.passing_percentage}%
            </p>
          </div>
        </div>

        {result.section_scores && Object.keys(result.section_scores).length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Section Breakdown
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {Object.entries(result.section_scores).map(([sec, val]) => (
                <div
                  key={sec}
                  className="flex items-center justify-between rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs"
                >
                  <span className="capitalize text-foreground">{sec.replace(/_/g, " ")}</span>
                  <Badge variant={val.passed ? "success" : "destructive"}>
                    {val.percentage !== null ? `${val.percentage}%` : "N/A"}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {result.answer_review && result.answer_review.length > 0 ? (
          <details className="rounded-lg border border-border bg-muted/35 p-3">
            <summary className="cursor-pointer text-xs font-medium text-foreground">
              Review Submitted Answers ({result.answer_review.length})
            </summary>
            <div className="mt-3 space-y-2.5 text-xs">
              {result.answer_review.map((ar) => (
                <div
                  key={ar.question_id}
                  className="space-y-1 rounded border border-border bg-card p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">
                      Q{ar.question_order}. {ar.prompt}
                    </span>
                    <Badge
                      variant={
                        ar.is_correct === true
                          ? "success"
                          : ar.is_correct === false
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {ar.marks_awarded} marks
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">{ar.explanation}</p>
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}
