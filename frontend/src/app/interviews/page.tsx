"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { PerformanceHistoryPanel } from "@/components/evaluations/performance-history-panel";
import {
  INTERVIEW_TYPE_LABELS,
  InterviewStatusBadge,
  PERSONA_LABELS,
} from "@/components/interviews/interview-badges";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { evaluationService } from "@/services/evaluation.service";
import { interviewService } from "@/services/interview.service";
import type { HistoricalPerformanceSummary, InterviewEvaluationSummary } from "@/types/evaluation";
import type { InterviewSessionSummary } from "@/types/interview";

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function InterviewsPage() {
  const [sessions, setSessions] = useState<InterviewSessionSummary[]>([]);
  const [evaluations, setEvaluations] = useState<InterviewEvaluationSummary[]>([]);
  const [historySummary, setHistorySummary] = useState<HistoricalPerformanceSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    setLoadError(null);
    try {
      const [list, evalData] = await Promise.all([
        interviewService.listSessions(),
        evaluationService.listEvaluations().catch(() => null),
      ]);
      setSessions(list);
      if (evalData) {
        setEvaluations(evalData.evaluations);
        setHistorySummary(evalData.history_summary);
      }
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load interview history.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="success">Phase 5 Active</Badge>
                <Badge variant="secondary">AI Evaluation &amp; Coaching</Badge>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
                AI Interview Sessions
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Configure tailored HR, technical, or behavioral interviews grounded in your
                uploaded resumes.
              </p>
            </div>
            <Button asChild className="shrink-0">
              <Link href="/interviews/new">
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Interview
              </Link>
            </Button>
          </div>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>Interview History ({sessions.length})</CardTitle>
              <CardDescription>
                Resume active/paused sessions or inspect post-interview evaluation summaries.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {isLoading ? (
                <div className="flex items-center gap-2 py-8 text-sm text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                  Loading interview history...
                </div>
              ) : loadError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{loadError}</span>
                </div>
              ) : sessions.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 p-10 text-center">
                  <MessageSquare
                    className="mx-auto mb-3 h-8 w-8 text-slate-500"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-slate-200">No interview sessions yet</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Start your first dynamic AI interview configured around your target role and
                    resume.
                  </p>
                  <Button asChild size="sm" className="mt-4">
                    <Link href="/interviews/new">Configure Interview</Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {sessions.map((session) => {
                    const isFinished =
                      session.status === "completed" || session.status === "cancelled";
                    const targetHref = isFinished
                      ? `/interviews/${session.id}/results`
                      : `/interviews/${session.id}`;
                    const actionLabel =
                      session.status === "draft"
                        ? "Prepare & Start"
                        : session.status === "active" || session.status === "paused"
                          ? "Enter Interview Room"
                          : "View Results";

                    return (
                      <div
                        key={session.id}
                        className="flex flex-col gap-4 rounded-xl border border-slate-800/90 bg-slate-950/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={targetHref}
                              className="truncate text-base font-medium text-slate-100 hover:text-sky-400"
                            >
                              {session.target_role}
                            </Link>
                            <InterviewStatusBadge status={session.status} />
                            <Badge variant="outline">
                              {INTERVIEW_TYPE_LABELS[session.interview_type]}
                            </Badge>
                            <Badge variant="secondary">{PERSONA_LABELS[session.persona]}</Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              {session.duration_minutes} min &bull; Question{" "}
                              {session.question_count} / {session.max_questions}
                            </span>
                            {session.resume_filename ? (
                              <span className="inline-flex items-center gap-1">
                                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                {session.resume_filename}
                              </span>
                            ) : (
                              <span>Role-only (no resume attached)</span>
                            )}
                            <span>Created {formatDateTime(session.created_at)}</span>
                          </div>
                        </div>

                        <Button asChild size="sm" variant="secondary" className="shrink-0">
                          <Link href={targetHref}>
                            {actionLabel}
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {!isLoading && historySummary ? (
            <PerformanceHistoryPanel evaluations={evaluations} historySummary={historySummary} />
          ) : null}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
