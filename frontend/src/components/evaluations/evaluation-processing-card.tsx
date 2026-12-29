"use client";

import React from "react";
import { AlertCircle, Clock, Loader2, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { EvaluationStatus } from "@/types/evaluation";

interface EvaluationProcessingCardProps {
  status: EvaluationStatus;
  answeredQuestions: number;
  totalQuestions: number;
  errorMessage?: string | null;
  evaluatorModel?: string;
  isSubmittingAction: boolean;
  onTriggerEvaluation: () => void;
  onRetryEvaluation: () => void;
}

export function EvaluationProcessingCard({
  status,
  answeredQuestions,
  totalQuestions,
  errorMessage,
  evaluatorModel,
  isSubmittingAction,
  onTriggerEvaluation,
  onRetryEvaluation,
}: EvaluationProcessingCardProps) {
  const isWorking = status === "pending" || status === "processing";
  const isFailed = status === "failed";
  const needsReview = status === "needs_review";

  return (
    <Card className="bg-slate-900/60" data-testid="evaluation-status-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isWorking ? (
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
            ) : isFailed ? (
              <AlertCircle className="h-5 w-5 text-red-400" aria-hidden="true" />
            ) : needsReview ? (
              <ShieldAlert className="h-5 w-5 text-amber-400" aria-hidden="true" />
            ) : (
              <Sparkles className="h-5 w-5 text-sky-400" aria-hidden="true" />
            )}
            <CardTitle>
              {isWorking
                ? "AI Evaluation in Progress"
                : isFailed
                  ? "Evaluation Needs Retry"
                  : needsReview
                    ? "Evaluation Requires Review"
                    : "Detailed AI Evaluation Available"}
            </CardTitle>
          </div>
          <Badge
            variant={
              isFailed ? "destructive" : needsReview ? "warning" : isWorking ? "secondary" : "outline"
            }
            className="capitalize"
          >
            {status.replace("_", " ")}
          </Badge>
        </div>
        <CardDescription>
          {isWorking
            ? `Evaluating ${answeredQuestions} answered question(s) out of ${totalQuestions} recorded turn(s) against the role rubric.`
            : isFailed
              ? "Your interview and transcript are safely persisted in PostgreSQL, but AI report generation encountered a recoverable issue."
              : needsReview
                ? "Automated evaluation flagged incomplete or low-confidence responses rather than fabricating scores."
                : "Generate question-wise scores, transcript evidence, and a personalized study plan."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {isWorking ? (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-4 text-sm text-slate-200">
            <div className="flex items-center gap-2 font-medium text-sky-300">
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                {status === "pending"
                  ? "Queued evaluation job..."
                  : "Scoring answers and building evidence-backed recommendations..."}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Scores and recommendations are only displayed after deterministic rubric validation
              completes. This view refreshes automatically.
            </p>
          </div>
        ) : null}

        {(isFailed || needsReview) && errorMessage ? (
          <div
            role="alert"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-200"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            {evaluatorModel
              ? `Evaluator model: ${evaluatorModel}`
              : "Uses persisted final candidate transcripts only."}
          </p>

          {status === "not_started" ? (
            <Button type="button" onClick={onTriggerEvaluation} disabled={isSubmittingAction}>
              {isSubmittingAction ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              Generate Detailed Evaluation
            </Button>
          ) : isFailed || needsReview ? (
            <Button
              type="button"
              variant="outline"
              onClick={onRetryEvaluation}
              disabled={isSubmittingAction}
            >
              {isSubmittingAction ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
              Retry Evaluation
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
