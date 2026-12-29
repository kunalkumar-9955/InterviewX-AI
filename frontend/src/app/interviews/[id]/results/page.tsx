"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Loader2,
  MessageSquare,
  Plus,
  Quote,
  ShieldCheck,
  TrendingUp,
  User as UserIcon,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { CategoryPerformanceChart } from "@/components/evaluations/category-performance-chart";
import { EvaluationProcessingCard } from "@/components/evaluations/evaluation-processing-card";
import { ImprovementPlanPanel } from "@/components/evaluations/improvement-plan-panel";
import { QuestionEvaluationAccordion } from "@/components/evaluations/question-evaluation-accordion";
import {
  INTERVIEW_TYPE_LABELS,
  InterviewStatusBadge,
  PERSONA_LABELS,
} from "@/components/interviews/interview-badges";
import { AppShell } from "@/components/layout/app-shell";
import { IntegrityReport } from "@/components/proctoring/integrity-report";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { extractApiError } from "@/lib/api-client";
import { evaluationService } from "@/services/evaluation.service";
import { interviewService } from "@/services/interview.service";
import { voiceService } from "@/services/voice.service";
import type {
  InterviewEvaluationDetail,
  InterviewEvaluationStatus,
} from "@/types/evaluation";
import type { InterviewSessionDetail } from "@/types/interview";
import type { TranscriptSegmentItem } from "@/types/voice";

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function InterviewResultsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const sessionId = params?.id;

  const [session, setSession] = useState<InterviewSessionDetail | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptSegmentItem[]>([]);
  const [evalStatus, setEvalStatus] = useState<InterviewEvaluationStatus | null>(null);
  const [evaluation, setEvaluation] = useState<InterviewEvaluationDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMutatingEval, setIsMutatingEval] = useState(false);

  const loadFullEvaluation = useCallback(async (sid: string) => {
    try {
      const report = await evaluationService.getSessionEvaluation(sid);
      setEvaluation(report);
    } catch {
      // Keep status card visible if detail has not finished flushing
    }
  }, []);

  const loadResults = useCallback(async () => {
    if (!sessionId) return;
    setLoadError(null);
    try {
      const [detail, segs, statusRes] = await Promise.all([
        interviewService.getSession(sessionId),
        voiceService.getSessionTranscripts(sessionId).catch(() => [] as TranscriptSegmentItem[]),
        evaluationService.getSessionEvaluationStatus(sessionId).catch(() => null),
      ]);
      if (detail.status === "draft" || detail.status === "active" || detail.status === "paused") {
        router.replace(`/interviews/${sessionId}`);
        return;
      }
      setSession(detail);
      setTranscripts(segs);
      setEvalStatus(statusRes);

      if (
        statusRes &&
        (statusRes.status === "completed" ||
          statusRes.status === "failed" ||
          statusRes.status === "needs_review")
      ) {
        await loadFullEvaluation(sessionId);
      }
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load interview results.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [loadFullEvaluation, router, sessionId]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  // Automatic status polling while evaluation is pending or processing
  useEffect(() => {
    if (!sessionId || !evalStatus) return;
    if (evalStatus.status !== "pending" && evalStatus.status !== "processing") return;

    const timer = setInterval(async () => {
      try {
        const nextStatus = await evaluationService.getSessionEvaluationStatus(sessionId);
        setEvalStatus(nextStatus);
        if (
          nextStatus.status === "completed" ||
          nextStatus.status === "failed" ||
          nextStatus.status === "needs_review"
        ) {
          await loadFullEvaluation(sessionId);
          // Refresh session so updated evaluation_summary is in sync too
          const updatedSession = await interviewService.getSession(sessionId).catch(() => null);
          if (updatedSession) setSession(updatedSession);
        }
      } catch {
        // tolerate transient polling error
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [evalStatus, loadFullEvaluation, sessionId]);

  async function handleTriggerEvaluation() {
    if (!sessionId) return;
    setIsMutatingEval(true);
    try {
      const detail = await evaluationService.requestSessionEvaluation(sessionId);
      setEvaluation(detail);
      setEvalStatus({
        id: detail.id,
        interview_session_id: detail.interview_session_id,
        status: detail.status,
        attempt_count: detail.attempt_count,
        total_questions: detail.total_questions,
        answered_questions: detail.answered_questions,
        evaluator_provider: detail.evaluator_provider,
        evaluator_model: detail.evaluator_model,
        error_message: detail.error_message,
        processing_started_at: detail.processing_started_at,
        completed_at: detail.completed_at,
      });
      toast.success("Evaluation scheduled.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to trigger interview evaluation.");
      toast.error(message);
    } finally {
      setIsMutatingEval(false);
    }
  }

  async function handleRetryEvaluation() {
    const evalId = evaluation?.id || evalStatus?.id;
    if (!evalId) return;
    setIsMutatingEval(true);
    try {
      const detail = await evaluationService.retryEvaluation(evalId);
      setEvaluation(detail);
      setEvalStatus({
        id: detail.id,
        interview_session_id: detail.interview_session_id,
        status: detail.status,
        attempt_count: detail.attempt_count,
        total_questions: detail.total_questions,
        answered_questions: detail.answered_questions,
        evaluator_provider: detail.evaluator_provider,
        evaluator_model: detail.evaluator_model,
        error_message: detail.error_message,
        processing_started_at: detail.processing_started_at,
        completed_at: detail.completed_at,
      });
      toast.success("Evaluation retry started.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to retry interview evaluation.");
      toast.error(message);
    } finally {
      setIsMutatingEval(false);
    }
  }

  const turns = session?.turns ?? [];
  const hasCompletedReport =
    Boolean(evaluation) && evaluation?.status === "completed";
  const hasReviewableReport =
    Boolean(evaluation) &&
    evaluation?.status === "needs_review" &&
    (evaluation?.answered_questions ?? 0) > 0;
  const showFullReport = hasCompletedReport || hasReviewableReport;

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm" className="text-slate-300">
              <Link href="/interviews">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Interviews
              </Link>
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              {session?.placement_context ? (
                <Button asChild size="sm" variant="outline">
                  <Link
                    href={`/placements/${session.placement_context.drive_id}/round/${session.placement_context.round_id}`}
                  >
                    Return to Placement Drive ({session.placement_context.company_name})
                  </Link>
                </Button>
              ) : null}
              <Button asChild size="sm">
                <Link href="/interviews/new">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New Interview
                </Link>
              </Button>
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
              Loading interview results...
            </div>
          ) : loadError || !session ? (
            <Card className="bg-slate-900/60">
              <CardContent className="p-6">
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{loadError || "Interview results not found."}</span>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Session Details Header */}
              <section className="space-y-3 rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <InterviewStatusBadge status={session.status} />
                  <Badge variant="outline">
                    {INTERVIEW_TYPE_LABELS[session.interview_type]}
                  </Badge>
                  <Badge variant="secondary">{PERSONA_LABELS[session.persona]}</Badge>
                  <Badge variant="outline" className="capitalize">
                    {session.current_difficulty}
                  </Badge>
                  <Badge variant="outline">{session.duration_minutes} min</Badge>
                </div>

                <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
                  {session.target_role} &mdash; Interview Results
                </h1>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Questions: {turns.length} / {session.max_questions}
                  </span>
                  {session.started_at ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      Started: {formatTimestamp(session.started_at)}
                    </span>
                  ) : null}
                  {session.ended_at ? (
                    <span>Ended: {formatTimestamp(session.ended_at)}</span>
                  ) : null}
                  <span>
                    {session.resume_filename
                      ? `Resume: ${session.resume_filename}`
                      : "Role-only session"}
                  </span>
                </div>
              </section>

              {/* Processing / Failed / Pending / Trigger Card (Never displays fake scores!) */}
              {session.status === "completed" && !showFullReport && evalStatus ? (
                <EvaluationProcessingCard
                  status={evalStatus.status}
                  answeredQuestions={evalStatus.answered_questions}
                  totalQuestions={evalStatus.total_questions}
                  errorMessage={evalStatus.error_message}
                  evaluatorModel={evalStatus.evaluator_model}
                  isSubmittingAction={isMutatingEval}
                  onTriggerEvaluation={() => void handleTriggerEvaluation()}
                  onRetryEvaluation={() => void handleRetryEvaluation()}
                />
              ) : null}

              {/* Completed Full Phase 5 Performance Report */}
              {session.status === "completed" && showFullReport && evaluation ? (
                <>
                  {/* A. Overall Performance KPIs */}
                  <section
                    aria-label="Overall Performance"
                    className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                    data-testid="overall-performance-cards"
                  >
                    <Card className="bg-slate-900/70">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>Overall Score</span>
                          <Award className="h-4 w-4 text-sky-400" aria-hidden="true" />
                        </div>
                        <p className="mt-2 text-3xl font-bold text-slate-50">
                          {evaluation.overall_score !== null
                            ? `${evaluation.overall_score.toFixed(1)}`
                            : "N/A"}
                          <span className="ml-1 text-sm font-normal text-slate-400">/ 100</span>
                        </p>
                        <p className="mt-1 text-[11px] text-sky-300">{evaluation.score_label}</p>
                      </CardContent>
                    </Card>

                    <Card className="bg-slate-900/70">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>Answered Questions</span>
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                        </div>
                        <p className="mt-2 text-3xl font-bold text-slate-50">
                          {evaluation.answered_questions}
                          <span className="ml-1 text-sm font-normal text-slate-400">
                            / {evaluation.total_questions}
                          </span>
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Scored from persisted transcripts
                        </p>
                      </CardContent>
                    </Card>

                    <Card className="bg-slate-900/70">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>AI Confidence</span>
                          <ShieldCheck className="h-4 w-4 text-sky-400" aria-hidden="true" />
                        </div>
                        <p className="mt-2 text-3xl font-bold text-slate-50">
                          {evaluation.confidence !== null
                            ? `${Math.round(evaluation.confidence * 100)}%`
                            : "N/A"}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Separate from performance score
                        </p>
                      </CardContent>
                    </Card>

                    <Card className="bg-slate-900/70">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>Evaluation Status</span>
                          <TrendingUp className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                        </div>
                        <div className="mt-2.5">
                          <Badge
                            variant={
                              evaluation.status === "completed" ? "success" : "warning"
                            }
                            className="capitalize"
                          >
                            {evaluation.status.replace("_", " ")}
                          </Badge>
                        </div>
                        <p className="mt-2 truncate text-[11px] text-slate-400">
                          {evaluation.evaluator_model || evaluation.evaluator_provider || "Local AI"}
                        </p>
                      </CardContent>
                    </Card>
                  </section>

                  {/* Completed Interview Summary: Executive Summary + Strengths + Improvement Areas + Next Recommendations */}
                  <Card className="bg-slate-900/60">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
                          <CardTitle>Completed Interview Summary</CardTitle>
                        </div>
                        {evaluation.status === "needs_review" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isMutatingEval}
                            onClick={() => void handleRetryEvaluation()}
                          >
                            Retry Evaluation
                          </Button>
                        ) : null}
                      </div>
                      <CardDescription>
                        Evidence-backed assessment generated strictly from your candidate transcript.
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-5">
                      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                        <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Executive Summary
                        </h2>
                        <p className="text-sm leading-relaxed text-slate-200">
                          {evaluation.executive_summary}
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                            Verified Strengths ({evaluation.strengths.length})
                          </h3>
                          {evaluation.strengths.length > 0 ? (
                            <div className="space-y-3">
                              {evaluation.strengths.map((s, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-md border border-slate-800/80 bg-slate-950/60 p-3 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2 font-semibold text-slate-100">
                                    <span>{s.title}</span>
                                    <Badge variant="outline" className="text-[10px]">
                                      Turn {s.turn_number}
                                    </Badge>
                                  </div>
                                  <p className="mt-1 text-slate-300">{s.detail}</p>
                                  {s.evidence ? (
                                    <p className="mt-1.5 flex items-start gap-1 italic text-slate-400">
                                      <Quote className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span>&ldquo;{s.evidence}&rdquo;</span>
                                    </p>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500">No strengths recorded.</p>
                          )}
                        </div>

                        <div className="space-y-2.5 rounded-lg border border-amber-500/20 bg-amber-500/5 p-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                            Targeted Improvement Areas ({evaluation.improvement_areas.length})
                          </h3>
                          {evaluation.improvement_areas.length > 0 ? (
                            <div className="space-y-3">
                              {evaluation.improvement_areas.map((area, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-md border border-slate-800/80 bg-slate-950/60 p-3 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2 font-semibold text-slate-100">
                                    <span>{area.title}</span>
                                    <Badge variant="outline" className="text-[10px]">
                                      Turn {area.turn_number}
                                    </Badge>
                                  </div>
                                  <p className="mt-1 text-slate-300">{area.detail}</p>
                                  <p className="mt-1 text-[11px] text-amber-200">
                                    <span className="font-semibold">Why it matters:</span>{" "}
                                    {area.why_it_matters}
                                  </p>
                                  {area.evidence ? (
                                    <p className="mt-1.5 flex items-start gap-1 italic text-slate-400">
                                      <Quote className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span>&ldquo;{area.evidence}&rdquo;</span>
                                    </p>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500">No critical gaps highlighted.</p>
                          )}
                        </div>
                      </div>

                      {evaluation.next_interview_recommendations.length > 0 ? (
                        <>
                          <Separator />
                          <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-4">
                            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
                              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Next Interview Recommendations</span>
                            </div>
                            <ul className="list-disc space-y-1.5 pl-4 text-sm text-slate-200">
                              {evaluation.next_interview_recommendations.map((rec, i) => (
                                <li key={i}>{rec}</li>
                              ))}
                            </ul>
                          </div>
                        </>
                      ) : null}
                    </CardContent>
                  </Card>

                  {/* B. Category-Wise Performance Chart */}
                  <CategoryPerformanceChart
                    categoryScores={evaluation.category_scores}
                    rubric={evaluation.scoring_rubric}
                    scoreLabel={evaluation.score_label}
                  />

                  {/* E. Question-Wise Answer Analysis */}
                  <QuestionEvaluationAccordion questions={evaluation.question_evaluations} />

                  {/* F. Personalized Learning Plan */}
                  <ImprovementPlanPanel plan={evaluation.improvement_plan} />
                </>
              ) : null}

              {/* Complete Conversation History (Always Preserved) */}
              <Card className="bg-slate-900/60">
                <CardHeader>
                  <CardTitle>Conversation History</CardTitle>
                  <CardDescription>
                    Complete persisted transcript of questions, candidate answers, and interviewer
                    reactions.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {turns.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      No interview questions or answers were recorded for this session.
                    </p>
                  ) : (
                    turns.map((turn) => (
                      <div
                        key={turn.id}
                        className="space-y-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-4"
                      >
                        <div className="flex items-start gap-2.5">
                          <MessageSquare
                            className="mt-0.5 h-4 w-4 shrink-0 text-sky-400"
                            aria-hidden="true"
                          />
                          <div className="flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs text-sky-300">
                              <span className="font-medium">
                                Q{turn.turn_number} &bull; {turn.topic || turn.question_type}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {formatTimestamp(turn.created_at)}
                              </span>
                            </div>
                            <p className="text-sm text-slate-100">{turn.question_text}</p>
                          </div>
                        </div>

                        {turn.candidate_answer ? (
                          <div className="flex items-start gap-2.5 rounded-md border border-slate-800 bg-slate-900/70 p-3">
                            <UserIcon
                              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                              aria-hidden="true"
                            />
                            <div className="flex-1 space-y-0.5">
                              <div className="flex items-center justify-between gap-2 text-xs text-emerald-300">
                                <span className="font-medium">Your Answer</span>
                                <span className="text-[11px] text-slate-500">
                                  {formatTimestamp(turn.answered_at)}
                                </span>
                              </div>
                              <p className="whitespace-pre-wrap text-sm text-slate-200">
                                {turn.candidate_answer}
                              </p>
                            </div>
                          </div>
                        ) : null}

                        {turn.spoken_response ? (
                          <div className="rounded-md border border-sky-500/20 bg-sky-500/5 p-3 text-sm text-slate-200">
                            <span className="text-xs font-medium uppercase tracking-wider text-sky-400">
                              {PERSONA_LABELS[session.persona]} ({turn.response_type}):{" "}
                            </span>
                            {turn.spoken_response}
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}

                  {transcripts.length > 0 ? (
                    <details className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
                      <summary className="cursor-pointer text-xs font-medium text-slate-300">
                        Synchronized Voice Transcript Log ({transcripts.length})
                      </summary>
                      <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
                        {transcripts.map((seg) => (
                          <div
                            key={seg.id}
                            className="flex flex-col gap-0.5 rounded border border-slate-800 bg-slate-900/60 p-2.5"
                          >
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span
                                className={
                                  seg.speaker === "ai"
                                    ? "font-semibold uppercase text-sky-300"
                                    : "font-semibold uppercase text-emerald-300"
                                }
                              >
                                {seg.speaker === "ai"
                                  ? PERSONA_LABELS[session.persona]
                                  : "Candidate"}{" "}
                                &bull; {seg.segment_type}
                              </span>
                              <span>{formatTimestamp(seg.timestamp)}</span>
                            </div>
                            <p className="text-slate-200">{seg.text}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </CardContent>
              </Card>

              {session.proctoring_summary?.id ? (
                <IntegrityReport proctoringSessionId={session.proctoring_summary.id} />
              ) : null}
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
