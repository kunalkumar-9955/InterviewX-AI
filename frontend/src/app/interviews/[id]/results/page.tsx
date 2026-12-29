"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquare,
  Plus,
  User as UserIcon,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import {
  INTERVIEW_TYPE_LABELS,
  InterviewStatusBadge,
  PERSONA_LABELS,
} from "@/components/interviews/interview-badges";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { extractApiError } from "@/lib/api-client";
import { interviewService } from "@/services/interview.service";
import { voiceService } from "@/services/voice.service";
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
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadResults = useCallback(async () => {
    if (!sessionId) return;
    setLoadError(null);
    try {
      const [detail, segs] = await Promise.all([
        interviewService.getSession(sessionId),
        voiceService.getSessionTranscripts(sessionId).catch(() => [] as TranscriptSegmentItem[]),
      ]);
      if (detail.status === "draft" || detail.status === "active" || detail.status === "paused") {
        router.replace(`/interviews/${sessionId}`);
        return;
      }
      setSession(detail);
      setTranscripts(segs);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load interview results.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [router, sessionId]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  const turns = session?.turns ?? [];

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

            <Button asChild size="sm">
              <Link href="/interviews/new">
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Interview
              </Link>
            </Button>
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
              {/* Session Details Card */}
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

              {/* Post-Interview Evaluation Summary */}
              {session.status === "completed" && session.evaluation_summary ? (
                <Card className="bg-slate-900/60">
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
                      <CardTitle>Completed Interview Summary</CardTitle>
                    </div>
                    <CardDescription>
                      Post-interview feedback grounded in your recorded answers and evidence.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                      <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Overall Summary
                      </h2>
                      <p className="text-sm leading-relaxed text-slate-200">
                        {session.evaluation_summary.overall_summary}
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                        <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Technical Depth
                        </h3>
                        <p className="text-sm text-slate-300">
                          {session.evaluation_summary.technical_depth_summary}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                        <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Communication
                        </h3>
                        <p className="text-sm text-slate-300">
                          {session.evaluation_summary.communication_summary}
                        </p>
                      </div>
                    </div>

                    <Separator />

                    <div className="grid gap-4 sm:grid-cols-2">
                      {(
                        [
                          ["Strengths", session.evaluation_summary.strengths],
                          ["Areas for Improvement", session.evaluation_summary.areas_for_improvement],
                          ["Recommended Topics", session.evaluation_summary.recommended_next_topics],
                          ["Evidence Highlights", session.evaluation_summary.evidence_highlights],
                        ] as const
                      ).map(([label, items]) => (
                        <div
                          key={label}
                          className="rounded-lg border border-slate-800 bg-slate-950/60 p-4"
                        >
                          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                            {label}
                          </h3>
                          {items && items.length > 0 ? (
                            <ul className="list-disc space-y-1.5 pl-4 text-sm text-slate-300">
                              {items.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-500">None noted.</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* Complete Conversation History */}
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
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
