"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Maximize2,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Square,
  User as UserIcon,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import {
  INTERVIEW_TYPE_LABELS,
  InterviewStatusBadge,
  PERSONA_LABELS,
} from "@/components/interviews/interview-badges";
import { VoiceInterviewPanel } from "@/components/interviews/voice-interview-panel";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useVoiceInterview } from "@/hooks/use-voice-interview";
import { extractApiError } from "@/lib/api-client";
import { unlockSharedAudioOutput } from "@/lib/interview-media";
import { interviewService } from "@/services/interview.service";
import type { InterviewSessionDetail } from "@/types/interview";

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function newSubmissionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function InterviewRoomPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id;

  const [session, setSession] = useState<InterviewSessionDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [submissionId, setSubmissionId] = useState<string>(() => newSubmissionId());
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
  const [isMutatingStatus, setIsMutatingStatus] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const autostartTriggeredRef = useRef(false);

  const voice = useVoiceInterview({
    sessionId,
    session,
    onSessionUpdate: (updated) => {
      setSession(updated);
      setIsMutatingStatus(false);
      setIsSubmittingAnswer(false);
    },
    onErrorMessage: (msg) => {
      if (msg) setTurnError(msg);
      setIsMutatingStatus(false);
      setIsSubmittingAnswer(false);
    },
  });

  const loadSession = useCallback(async () => {
    if (!sessionId) return;
    setLoadError(null);
    try {
      const detail = await interviewService.getSession(sessionId);
      setSession(detail);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load interview session.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  // Fast single-hop startup from /interviews/new directly over live WebSocket
  useEffect(() => {
    if (!sessionId || !session || session.status !== "draft" || !voice.wsConnected) return;
    if (autostartTriggeredRef.current || typeof window === "undefined") return;
    const key = `ivx_autostart_${sessionId}`;
    if (window.sessionStorage.getItem(key) === "1") {
      autostartTriggeredRef.current = true;
      window.sessionStorage.removeItem(key);
      setIsMutatingStatus(true);
      void voice.startInterviewVoice();
    }
  }, [session, sessionId, voice]);

  async function handleStart() {
    if (!sessionId) return;
    // Synchronously unlock audio output and request fullscreen within the Start Interview gesture
    unlockSharedAudioOutput();
    void voice.enterFullscreen();

    setIsMutatingStatus(true);
    setTurnError(null);
    if (voice.wsConnected && (await voice.startInterviewVoice())) {
      toast.success("Interview starting...");
      return;
    }
    try {
      const updated = await interviewService.startSession(sessionId);
      setSession(updated);
      toast.success("Interview started.");
    } catch (err) {
      const { message } = extractApiError(err, "Failed to start interview.");
      setTurnError(message);
      toast.error(message);
    } finally {
      setIsMutatingStatus(false);
    }
  }

  async function handleVoiceOrHttpAnswer(explicitText?: string) {
    if (!sessionId || !session) return;
    const textToSend = (
      explicitText ?? `${voice.candidateFinalText} ${voice.candidateInterimText}`
    ).trim();
    if (textToSend.length < 2) {
      setTurnError("Please speak or write a response before submitting.");
      return;
    }

    setTurnError(null);
    setIsSubmittingAnswer(true);

    if (voice.wsConnected) {
      const ok = await voice.finishAnswer(textToSend);
      if (ok) return;
    }

    try {
      const res = await interviewService.submitAnswer(sessionId, textToSend, submissionId);
      setSession(res.session);
      voice.setCandidateFinalText("");
      setSubmissionId(newSubmissionId());
      if (res.session.status === "completed") {
        toast.success("Interview completed! Evaluation summary is ready.");
      }
    } catch (err) {
      const { message } = extractApiError(err, "Unable to process your answer.");
      setTurnError(message);
      toast.error(message);
      void loadSession();
    } finally {
      setIsSubmittingAnswer(false);
    }
  }

  async function handleRetryTurn() {
    if (!sessionId) return;
    setTurnError(null);
    setIsSubmittingAnswer(true);
    if (voice.wsConnected && (await voice.retryTurnVoice())) {
      return;
    }
    try {
      const res = await interviewService.retryPendingTurn(sessionId);
      setSession(res.session);
      voice.setCandidateFinalText("");
      setSubmissionId(newSubmissionId());
      toast.success("AI interviewer responded.");
    } catch (err) {
      const { message } = extractApiError(err, "AI retry failed. Your answer remains saved.");
      setTurnError(message);
      toast.error(message);
    } finally {
      setIsSubmittingAnswer(false);
    }
  }

  async function handlePause() {
    if (!sessionId) return;
    setIsMutatingStatus(true);
    setTurnError(null);
    if (voice.wsConnected && (await voice.pauseInterviewVoice())) {
      toast.success("Interview paused.");
      return;
    }
    try {
      const updated = await interviewService.pauseSession(sessionId);
      setSession(updated);
      toast.success("Interview paused.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to pause interview.");
      toast.error(message);
    } finally {
      setIsMutatingStatus(false);
    }
  }

  async function handleResume() {
    if (!sessionId) return;
    setIsMutatingStatus(true);
    setTurnError(null);
    if (voice.wsConnected && (await voice.resumeInterviewVoice())) {
      toast.success("Interview resumed.");
      return;
    }
    try {
      const updated = await interviewService.resumeSession(sessionId);
      setSession(updated);
      toast.success("Interview resumed.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to resume interview.");
      toast.error(message);
    } finally {
      setIsMutatingStatus(false);
    }
  }

  async function handleEndInterview() {
    if (!sessionId) return;
    setIsMutatingStatus(true);
    setTurnError(null);
    setConfirmEnd(false);
    if (voice.wsConnected && (await voice.endInterviewVoice())) {
      toast.success("Interview completed.");
      return;
    }
    try {
      const updated = await interviewService.endSession(sessionId);
      setSession(updated);
      void voice.exitFullscreen();
      toast.success("Interview completed.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to end interview.");
      toast.error(message);
    } finally {
      setIsMutatingStatus(false);
    }
  }

  async function handleCancelDraft() {
    if (!sessionId) return;
    setIsMutatingStatus(true);
    try {
      const updated = await interviewService.cancelSession(sessionId);
      setSession(updated);
      void voice.exitFullscreen();
      toast.success("Interview cancelled.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to cancel interview.");
      toast.error(message);
    } finally {
      setIsMutatingStatus(false);
    }
  }

  const completedTurns = (session?.turns ?? []).filter((t) => Boolean(t.spoken_response));
  const progressPct = session
    ? Math.min(100, Math.round((session.question_count / Math.max(1, session.max_questions)) * 100))
    : 0;

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm" className="text-slate-300">
              <Link href="/interviews">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Interviews
              </Link>
            </Button>

            {session &&
            (session.status === "active" || session.status === "paused") &&
            !voice.isFullscreen ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void voice.enterFullscreen()}
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                Enter Fullscreen
              </Button>
            ) : null}
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
              Loading interview room...
            </div>
          ) : loadError || !session ? (
            <Card className="bg-slate-900/60">
              <CardContent className="p-6">
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{loadError || "Interview session not found."}</span>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <section className="space-y-4 rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-2">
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
                      {session.target_role}
                    </h1>
                    <p className="text-xs text-slate-400">
                      {session.resume_filename
                        ? `Attached Resume: ${session.resume_filename}`
                        : "Role-only interview session"}
                    </p>
                  </div>

                  {session.status === "active" || session.status === "paused" ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {session.status === "active" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isMutatingStatus || isSubmittingAnswer}
                          onClick={() => void handlePause()}
                        >
                          <Pause className="h-4 w-4" aria-hidden="true" />
                          Pause
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isMutatingStatus}
                          onClick={() => void handleResume()}
                        >
                          <Play className="h-4 w-4" aria-hidden="true" />
                          Resume
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isMutatingStatus || isSubmittingAnswer}
                        onClick={() => setConfirmEnd(true)}
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        End Interview
                      </Button>
                    </div>
                  ) : null}
                </div>

                {session.status === "active" || session.status === "paused" ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>
                        Stage: <strong className="capitalize">{session.current_stage}</strong>
                        {session.current_topic ? ` • Topic: ${session.current_topic}` : ""}
                      </span>
                      <span>
                        Question {session.question_count} of {session.max_questions}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                ) : null}
              </section>

              {voice.fullscreenExitedAt && session.status === "active" ? (
                <div
                  role="alert"
                  className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-200">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <span>
                      Fullscreen mode exited at {voice.fullscreenExitedAt}. Re-enter fullscreen for
                      a distraction-free interview. (Note: browser fullscreen does not prevent
                      OS-level application switching.)
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0 border-amber-400/50 text-amber-100 hover:bg-amber-500/20"
                    onClick={() => void voice.enterFullscreen()}
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Re-enter Fullscreen
                  </Button>
                </div>
              ) : voice.fullscreenError && session.status === "active" ? (
                <div
                  role="status"
                  className="flex flex-col gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="text-xs text-sky-200">{voice.fullscreenError}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void voice.enterFullscreen()}
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Enter Fullscreen
                  </Button>
                </div>
              ) : null}

              {confirmEnd ? (
                <div
                  role="alertdialog"
                  aria-label="Confirm ending interview"
                  className="flex flex-col gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-sm text-red-200">
                    End this interview now and generate your post-interview summary?
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isMutatingStatus}
                      onClick={() => setConfirmEnd(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isMutatingStatus}
                      onClick={() => void handleEndInterview()}
                    >
                      {isMutatingStatus ? "Ending..." : "Confirm End Interview"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {turnError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{turnError}</span>
                </div>
              ) : null}

              {session.status === "draft" ? (
                <>
                  <VoiceInterviewPanel
                    session={session}
                    voiceState={voice.voiceState}
                    wsConnected={voice.wsConnected}
                    reconnectAttempt={voice.reconnectAttempt}
                    micPermission={voice.micPermission}
                    micLabel={voice.micLabel}
                    audioInputDevices={voice.audioInputDevices}
                    selectedMicId={voice.selectedMicId}
                    onSelectMicId={voice.setSelectedMicId}
                    isMicTesting={voice.isMicTesting}
                    onToggleMicTest={() => void voice.toggleMicTest()}
                    micInputWarning={voice.micInputWarning}
                    speakerReady={voice.speakerReady}
                    browserSpeechSupported={voice.browserSpeechSupported}
                    voiceHealth={voice.voiceHealth}
                    selectedSttMode={voice.selectedSttMode}
                    onChangeSttMode={voice.setSelectedSttMode}
                    autoListenAfterQuestion={voice.autoListenAfterQuestion}
                    onToggleAutoListen={voice.setAutoListenAfterQuestion}
                    silenceThresholdMs={voice.silenceThresholdMs}
                    onChangeSilenceThresholdMs={voice.setSilenceThresholdMs}
                    silenceCountdownMs={voice.silenceCountdownMs}
                    isMicMuted={voice.isMicMuted}
                    speechDetected={voice.speechDetected}
                    audioLevel={voice.audioLevel}
                    aiAudioLevel={voice.aiAudioLevel}
                    silenceSeconds={voice.silenceSeconds}
                    isTabHidden={voice.isTabHidden}
                    liveAiTranscript={voice.liveAiTranscript}
                    isAiSpeaking={voice.isAiSpeaking}
                    activeTtsProvider={voice.activeTtsProvider}
                    activeVoiceName={voice.activeVoiceName}
                    candidateFinalText={voice.candidateFinalText}
                    onChangeCandidateFinalText={voice.setCandidateFinalText}
                    candidateInterimText={voice.candidateInterimText}
                    transcriptHistory={voice.transcriptHistory}
                    voiceError={voice.voiceError}
                    cameraEnabled={voice.cameraEnabled}
                    cameraStream={voice.cameraStream}
                    onCheckDevices={() => void voice.checkMediaDevices()}
                    onToggleMic={() => void voice.toggleMic()}
                    onRepeatQuestion={() => void voice.repeatQuestion()}
                    onStopAiAudio={voice.stopAiAudio}
                    onSubmitRecoveryAnswer={(txt) => void handleVoiceOrHttpAnswer(txt)}
                    onToggleCamera={() => void voice.toggleCamera()}
                  />
                  <Card className="border-slate-800/90 bg-slate-900/75">
                    <CardHeader>
                      <CardTitle>Interview Preparation Summary</CardTitle>
                      <CardDescription>
                        Confirm your session settings and check your microphone and speakers above.
                        Clicking Start Interview enters fullscreen mode and plays the first AI
                        question automatically.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                          <p className="text-xs text-slate-400">Selected Role &amp; Type</p>
                          <p className="mt-0.5 font-medium text-slate-100">
                            {session.target_role} &bull;{" "}
                            {INTERVIEW_TYPE_LABELS[session.interview_type]}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                          <p className="text-xs text-slate-400">Persona &amp; Difficulty</p>
                          <p className="mt-0.5 font-medium capitalize text-slate-100">
                            {PERSONA_LABELS[session.persona]} &bull; {session.initial_difficulty}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                          <p className="text-xs text-slate-400">Duration &amp; Speech Engine</p>
                          <p className="mt-0.5 font-medium text-slate-100">
                            {session.duration_minutes} min &bull;{" "}
                            {voice.selectedSttMode === "local_vosk"
                              ? "Local Offline Vosk"
                              : "Browser SpeechRecognition"}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(session.focus_topics || []).map((topic) => (
                          <Badge key={topic} variant="secondary">
                            {topic}
                          </Badge>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                      <Button
                        type="button"
                        disabled={isMutatingStatus}
                        onClick={() => void handleStart()}
                      >
                        {isMutatingStatus ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            Generating opening question...
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4" aria-hidden="true" />
                            Start Interview
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isMutatingStatus}
                        onClick={() => void handleCancelDraft()}
                      >
                        Cancel Session
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                </>
              ) : null}

              {completedTurns.length > 0 ? (
                <Card className="bg-slate-900/60">
                  <CardHeader>
                    <CardTitle>Conversation History</CardTitle>
                    <CardDescription>
                      {session.status === "completed"
                        ? "Full persisted transcript of your interview session."
                        : "Previous questions, your responses, and interviewer reactions."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {completedTurns.map((turn) => (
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
                                {formatShortTime(turn.created_at)}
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
                                  {formatShortTime(turn.answered_at)}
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
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              {session.status === "active" || session.status === "paused" ? (
                <>
                  <VoiceInterviewPanel
                    session={session}
                    voiceState={voice.voiceState}
                    wsConnected={voice.wsConnected}
                    reconnectAttempt={voice.reconnectAttempt}
                    micPermission={voice.micPermission}
                    micLabel={voice.micLabel}
                    audioInputDevices={voice.audioInputDevices}
                    selectedMicId={voice.selectedMicId}
                    onSelectMicId={voice.setSelectedMicId}
                    isMicTesting={voice.isMicTesting}
                    onToggleMicTest={() => void voice.toggleMicTest()}
                    micInputWarning={voice.micInputWarning}
                    speakerReady={voice.speakerReady}
                    browserSpeechSupported={voice.browserSpeechSupported}
                    voiceHealth={voice.voiceHealth}
                    selectedSttMode={voice.selectedSttMode}
                    onChangeSttMode={voice.setSelectedSttMode}
                    autoListenAfterQuestion={voice.autoListenAfterQuestion}
                    onToggleAutoListen={voice.setAutoListenAfterQuestion}
                    silenceThresholdMs={voice.silenceThresholdMs}
                    onChangeSilenceThresholdMs={voice.setSilenceThresholdMs}
                    silenceCountdownMs={voice.silenceCountdownMs}
                    isMicMuted={voice.isMicMuted}
                    speechDetected={voice.speechDetected}
                    audioLevel={voice.audioLevel}
                    aiAudioLevel={voice.aiAudioLevel}
                    silenceSeconds={voice.silenceSeconds}
                    isTabHidden={voice.isTabHidden}
                    liveAiTranscript={voice.liveAiTranscript}
                    isAiSpeaking={voice.isAiSpeaking}
                    activeTtsProvider={voice.activeTtsProvider}
                    activeVoiceName={voice.activeVoiceName}
                    candidateFinalText={voice.candidateFinalText}
                    onChangeCandidateFinalText={voice.setCandidateFinalText}
                    candidateInterimText={voice.candidateInterimText}
                    transcriptHistory={voice.transcriptHistory}
                    voiceError={voice.voiceError}
                    cameraEnabled={voice.cameraEnabled}
                    cameraStream={voice.cameraStream}
                    onCheckDevices={() => void voice.checkMediaDevices()}
                    onToggleMic={() => void voice.toggleMic()}
                    onRepeatQuestion={() => void voice.repeatQuestion()}
                    onStopAiAudio={voice.stopAiAudio}
                    onSubmitRecoveryAnswer={(txt) => void handleVoiceOrHttpAnswer(txt)}
                    onToggleCamera={() => void voice.toggleCamera()}
                  />

                  {session.has_pending_answer ? (
                    <Card className="border-amber-500/40 bg-slate-900/70">
                      <CardContent className="p-4">
                        <div
                          role="status"
                          className="flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex items-start gap-2.5 text-sm text-amber-200">
                            <AlertTriangle
                              className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                              aria-hidden="true"
                            />
                            <div>
                              <p className="font-medium">Your answer is saved safely</p>
                              <p className="text-xs text-amber-100/80">
                                The AI interviewer did not finish responding. Click Retry to
                                generate the next turn without re-entering your answer.
                              </p>
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSubmittingAnswer || session.status !== "active"}
                            onClick={() => void handleRetryTurn()}
                            className="shrink-0"
                          >
                            <RefreshCw
                              className={`h-4 w-4 ${isSubmittingAnswer ? "animate-spin" : ""}`}
                              aria-hidden="true"
                            />
                            Retry AI Response
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ) : null}
                </>
              ) : null}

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
                      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Overall Summary
                      </h4>
                      <p className="text-sm leading-relaxed text-slate-200">
                        {session.evaluation_summary.overall_summary}
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                        <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Technical Depth
                        </h4>
                        <p className="text-sm text-slate-300">
                          {session.evaluation_summary.technical_depth_summary}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                        <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Communication
                        </h4>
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
                          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                            {label}
                          </h4>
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
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
