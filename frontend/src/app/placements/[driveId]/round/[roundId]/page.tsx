"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Loader2,
  MessageSquare,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { AptitudeAssessment } from "@/components/placements/aptitude-assessment";
import { CodingAssessment } from "@/components/placements/coding-assessment";
import { RoundInstructions } from "@/components/placements/round-instructions";
import { RoundResultCard } from "@/components/placements/round-result-card";
import { TechnicalAssessment } from "@/components/placements/technical-assessment";
import { ConsentDialog } from "@/components/proctoring/consent-dialog";
import { IntegrityReport } from "@/components/proctoring/integrity-report";
import { ActiveProctoringStrip } from "@/components/proctoring/monitoring-indicator";
import { PreflightCheck } from "@/components/proctoring/preflight-check";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useProctoring } from "@/hooks/use-proctoring";
import { extractApiError } from "@/lib/api-client";
import { requestInterviewFullscreen } from "@/lib/interview-media";
import { placementsService } from "@/services/placements.service";
import { proctoringService } from "@/services/proctoring.service";
import type { RoundQuestionsPayload, RoundResultPayload } from "@/types/placements";

export default function PlacementRoundPage() {
  const params = useParams<{ driveId: string; roundId: string }>();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const driveId = params?.driveId;
  const roundId = params?.roundId;

  const [roundData, setRoundData] = useState<RoundQuestionsPayload | null>(null);
  const [roundResult, setRoundResult] = useState<RoundResultPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingCode, setIsSubmittingCode] = useState(false);
  const [isStartingRound, setIsStartingRound] = useState(false);
  const [isRefreshingInterview, setIsRefreshingInterview] = useState(false);
  const [selectedPolicyCode, setSelectedPolicyCode] = useState<string>("standard-integrity");
  const [isMutatingProctoring, setIsMutatingProctoring] = useState(false);

  const proctorAssessmentType =
    roundData?.round.round_type === "aptitude"
      ? "aptitude"
      : roundData?.round.round_type === "coding"
        ? "coding"
        : roundData?.round.round_type === "technical_test"
          ? "technical_test"
          : "placement_interview";

  const proctoring = useProctoring({
    assessmentType: proctorAssessmentType,
    placementRoundId: roundId ?? null,
    policyCode: selectedPolicyCode,
    enableCamera: true,
    enableAudio:
      selectedPolicyCode === "strict-camera-mic" ||
      roundData?.round.proctoring_summary?.policy_code === "strict-camera-mic",
    blockContextMenuAndCopy: true,
  });

  const { setSession: setProctoringSession } = proctoring;

  const loadRoundState = useCallback(async () => {
    if (!driveId || !roundId) return;
    setLoadError(null);
    try {
      const qPayload = await placementsService.getRoundQuestions(driveId, roundId);
      setRoundData(qPayload);
      if (qPayload.round.proctoring_summary?.id) {
        const ps = await proctoringService
          .getSession(qPayload.round.proctoring_summary.id)
          .catch(() => null);
        if (ps) setProctoringSession(ps);
      }

      const st = qPayload.round.status;
      if (
        st === "submitted" ||
        st === "result_pending" ||
        st === "qualified" ||
        st === "not_qualified" ||
        st === "needs_review" ||
        (st === "in_progress" && qPayload.round.interview_session_id)
      ) {
        const res = await placementsService.getRoundResult(driveId, roundId).catch(() => null);
        if (res && (res.result_released || res.status === "result_pending" || res.status === "qualified" || res.status === "not_qualified" || res.status === "needs_review")) {
          setRoundResult(res);
          const refreshed = await placementsService.getRoundQuestions(driveId, roundId);
          setRoundData(refreshed);
        }
      }
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load placement round.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [driveId, roundId, setProctoringSession]);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    void loadRoundState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveId, isAuthLoading, isAuthenticated, roundId, setProctoringSession]);

  async function handleStartThisRound() {
    if (!driveId || !roundId) return;
    if (
      proctoring.session &&
      proctoring.session.consent_status !== "accepted" &&
      proctoring.session.consent_status !== "declined"
    ) {
      toast.error("Please accept or decline proctoring consent before starting.");
      return;
    }

    if (proctoring.session?.consent_status === "accepted") {
      void requestInterviewFullscreen();
      const startedProctor = await proctoring.startMonitoring(true);
      if (!startedProctor || startedProctor.status !== "active") {
        toast.error(
          proctoring.errorMessage ||
            "Required camera/microphone permissions are unavailable for this policy."
        );
        return;
      }
    }

    setIsStartingRound(true);
    try {
      await placementsService.startRound(driveId, roundId);
      await loadRoundState();
    } catch (err) {
      const { message } = extractApiError(err, "Unable to start this round.");
      toast.error(message);
    } finally {
      setIsStartingRound(false);
    }
  }

  async function handleSaveAnswer(
    questionId: string,
    selectedAnswer: Record<string, unknown>,
    isMarkedForReview: boolean
  ) {
    if (!driveId || !roundId) return;
    const res = await placementsService.saveRoundAnswers(driveId, roundId, [
      {
        question_id: questionId,
        selected_answer: selectedAnswer,
        is_marked_for_review: isMarkedForReview,
      },
    ]);
    if (res.auto_expired) {
      toast.info("Timer expired. Assessment was auto-submitted.");
      await proctoring.completeMonitoring();
      await loadRoundState();
    }
  }

  async function handleSubmitAssessment(submissionId: string) {
    if (!driveId || !roundId) return;
    setIsSubmitting(true);
    try {
      await proctoring.completeMonitoring();
      const res = await placementsService.submitRound(driveId, roundId, submissionId);
      setRoundResult(res.result);
      await loadRoundState();
      toast.success("Round submitted successfully.");
    } catch (err) {
      const { message } = extractApiError(err, "Failed to submit round.");
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRunSampleTests(
    questionId: string,
    language: string,
    sourceCode: string,
    customInput?: string | null
  ) {
    if (!driveId || !roundId) return null;
    try {
      return await placementsService.runCodingSampleTests(driveId, roundId, {
        question_id: questionId,
        language,
        source_code: sourceCode,
        custom_input: customInput ?? null,
      });
    } catch (err) {
      const { message } = extractApiError(err, "Unable to run code.");
      toast.error(message);
      return null;
    }
  }

  async function handleReviewStatic(
    questionId: string,
    language: string,
    sourceCode: string
  ) {
    if (!driveId || !roundId) return null;
    try {
      return await placementsService.reviewCodingStatic(driveId, roundId, {
        question_id: questionId,
        language,
        source_code: sourceCode,
      });
    } catch (err) {
      const { message } = extractApiError(err, "Unable to run static code review.");
      toast.error(message);
      return null;
    }
  }

  async function handleSubmitCode(questionId: string, language: string, sourceCode: string) {
    if (!driveId || !roundId) return;
    setIsSubmittingCode(true);
    try {
      await placementsService.submitCodingSolution(driveId, roundId, {
        question_id: questionId,
        language,
        source_code: sourceCode,
      });
      await loadRoundState();
      toast.info("Code submission saved (sandbox execution status updated).");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to save coding submission.");
      toast.error(message);
    } finally {
      setIsSubmittingCode(false);
    }
  }

  async function handleSyncInterviewRound() {
    if (!driveId || !roundId) return;
    setIsRefreshingInterview(true);
    try {
      const res = await placementsService.getRoundResult(driveId, roundId);
      setRoundResult(res);
      await loadRoundState();
      if (res.result_released) {
        toast.success("Interview evaluation synced to placement round.");
      } else {
        toast.info(res.message || "Waiting for interview completion or scheduled release.");
      }
    } catch (err) {
      const { message } = extractApiError(err, "Unable to check interview status.");
      toast.error(message);
    } finally {
      setIsRefreshingInterview(false);
    }
  }

  const round = roundData?.round ?? null;
  const attempt = roundData?.attempt ?? null;
  const isInterviewRound =
    round?.round_type === "technical_interview" ||
    round?.round_type === "managerial_interview" ||
    round?.round_type === "hr_interview";

  const showResultCard =
    roundResult !== null &&
    round !== null &&
    round.status !== "upcoming" &&
    (round.status !== "in_progress" || roundResult.result_released);

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm">
              <Link href={driveId ? `/placements/${driveId}/overview` : "/placements"}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Drive Overview
              </Link>
            </Button>

            {driveId ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/placements/${driveId}/results`}>
                  View Placement Report
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Loading round workspace...
            </div>
          ) : loadError || !roundData || !round ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span>{loadError || "Round not found."}</span>
            </div>
          ) : (
            <>
              <RoundInstructions round={round} />

              {round.status === "locked" ? (
                <Card>
                  <CardContent className="p-6 text-sm text-muted-foreground">
                    This round is currently locked. Complete and qualify in earlier rounds first.
                  </CardContent>
                </Card>
              ) : round.status === "upcoming" ? (
                <div className="space-y-4">
                  <Card data-testid="placement-proctoring-setup">
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">
                            Assessment Integrity &amp; Proctoring (Optional)
                          </CardTitle>
                          <CardDescription>
                            Enable consent-based focus, fullscreen, and local camera monitoring for
                            this assessment round.
                          </CardDescription>
                        </div>
                        {!proctoring.session ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label="Round proctoring policy"
                              value={selectedPolicyCode}
                              onChange={(e) => setSelectedPolicyCode(e.target.value)}
                              className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
                            >
                              <option value="standard-integrity">Standard Integrity Monitoring</option>
                              <option value="strict-camera-mic">Strict Camera &amp; Audio</option>
                            </select>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={proctoring.isInitializing}
                              onClick={() => void proctoring.initializeSession(selectedPolicyCode)}
                            >
                              Enable Integrity Proctoring
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </CardHeader>
                    {proctoring.session ? (
                      <CardContent className="space-y-4">
                        <ConsentDialog
                          policy={proctoring.session.policy}
                          consentAccepted={proctoring.session.consent_status === "accepted"}
                          isSubmitting={isMutatingProctoring}
                          onAccept={() => {
                            setIsMutatingProctoring(true);
                            void proctoring
                              .submitConsent(true)
                              .finally(() => setIsMutatingProctoring(false));
                          }}
                          onDecline={() => {
                            setIsMutatingProctoring(true);
                            void proctoring
                              .submitConsent(false)
                              .finally(() => setIsMutatingProctoring(false));
                          }}
                        />

                        {proctoring.session.consent_status === "accepted" ? (
                          <PreflightCheck
                            session={proctoring.session}
                            cameraPermission={
                              proctoring.camera.permission !== "not_requested"
                                ? proctoring.camera.permission
                                : proctoring.session.camera_permission
                            }
                            microphonePermission={
                              proctoring.audio.permission !== "not_requested"
                                ? proctoring.audio.permission
                                : proctoring.session.microphone_permission
                            }
                            visionStatus={
                              proctoring.camera.visionStatus !== "inactive"
                                ? proctoring.camera.visionStatus
                                : proctoring.session.vision_model_status
                            }
                            audioStatus={
                              proctoring.audio.monitorStatus !== "inactive"
                                ? proctoring.audio.monitorStatus
                                : proctoring.session.audio_monitor_status
                            }
                            isOnline={proctoring.isOnline}
                            isFullscreenSupported={
                              typeof document !== "undefined" &&
                              typeof document.documentElement?.requestFullscreen === "function"
                            }
                            isChecking={isMutatingProctoring}
                            onRunChecks={() => {
                              setIsMutatingProctoring(true);
                              void proctoring
                                .runPreflightChecks()
                                .finally(() => setIsMutatingProctoring(false));
                            }}
                          />
                        ) : null}
                      </CardContent>
                    ) : null}
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Ready to Begin Round {round.round_number}</CardTitle>
                      <CardDescription>
                        Starting locks the timer / linked interview session to this drive round.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button
                        type="button"
                        disabled={
                          isStartingRound ||
                          Boolean(
                            proctoring.session &&
                              proctoring.session.consent_status !== "accepted" &&
                              proctoring.session.consent_status !== "declined"
                          )
                        }
                        onClick={() => void handleStartThisRound()}
                      >
                        {isStartingRound ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : null}
                        Begin {round.name}
                      </Button>
                    </CardContent>
                  </Card>
                </div>
              ) : showResultCard && roundResult ? (
                <div className="space-y-4">
                  <RoundResultCard result={roundResult} />
                  {(proctoring.session?.id || round.proctoring_summary?.id) ? (
                    <IntegrityReport
                      proctoringSessionId={
                        (proctoring.session?.id || round.proctoring_summary?.id) as string
                      }
                    />
                  ) : null}
                </div>
              ) : isInterviewRound ? (
                <Card data-testid="placement-interview-round-card">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="h-5 w-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                        <CardTitle>{round.name} &mdash; Live Interview Room</CardTitle>
                      </div>
                      <Badge variant="outline">AI Interview Integrated</Badge>
                    </div>
                    <CardDescription>
                      This placement round runs directly inside the InterviewX AI dynamic interview
                      room and uses evidence-based rubric scoring upon completion.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-3">
                    {round.interview_session_id ? (
                      <Button asChild>
                        <Link href={`/interviews/${round.interview_session_id}`}>
                          Open Interview Room
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    ) : null}

                    <Button
                      type="button"
                      variant="outline"
                      disabled={isRefreshingInterview}
                      onClick={() => void handleSyncInterviewRound()}
                    >
                      {isRefreshingInterview ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      )}
                      Sync Interview Evaluation
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  <ActiveProctoringStrip
                    active={proctoring.session?.status === "active"}
                    faceState={proctoring.camera.faceState}
                    faceCount={proctoring.camera.faceCount}
                    faceConfidence={proctoring.camera.confidence}
                    audioState={proctoring.audio.activityState}
                    isFullscreen={proctoring.isFullscreen}
                    cameraStream={proctoring.camera.cameraStream}
                    attachVideoElement={proctoring.camera.attachVideoElement}
                    warning={proctoring.activeWarning}
                    onDismissWarning={proctoring.dismissWarning}
                    onEnterFullscreen={() => void requestInterviewFullscreen()}
                  />
                  {round.round_type === "coding" ? (
                    <CodingAssessment
                      items={roundData.items}
                      sandboxAvailable={roundData.coding_sandbox.available}
                      sandboxReason={roundData.coding_sandbox.reason}
                      submissions={roundData.coding_submissions}
                      isSubmittingCode={isSubmittingCode}
                      isFinalizingRound={isSubmitting}
                      onRunSampleTests={handleRunSampleTests}
                      onReviewStatic={handleReviewStatic}
                      onSubmitCode={handleSubmitCode}
                      onFinalizeRound={() => handleSubmitAssessment(`code-${Date.now()}`)}
                    />
                  ) : round.round_type === "aptitude" ? (
                    <AptitudeAssessment
                      items={roundData.items}
                      initialRemainingSeconds={
                        attempt?.remaining_seconds ?? round.duration_minutes * 60
                      }
                      isSubmitting={isSubmitting}
                      onSaveAnswer={handleSaveAnswer}
                      onSubmitRound={handleSubmitAssessment}
                    />
                  ) : (
                    <TechnicalAssessment
                      items={roundData.items}
                      initialRemainingSeconds={
                        attempt?.remaining_seconds ?? round.duration_minutes * 60
                      }
                      isSubmitting={isSubmitting}
                      onSaveAnswer={handleSaveAnswer}
                      onSubmitRound={handleSubmitAssessment}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
