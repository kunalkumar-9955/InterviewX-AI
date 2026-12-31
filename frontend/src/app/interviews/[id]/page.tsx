"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Mic,
  Play,
  ShieldCheck,
  Volume2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { ActiveInterviewStudio } from "@/components/interviews/active-interview-studio";
import {
  INTERVIEW_TYPE_LABELS,
  InterviewStatusBadge,
  PERSONA_LABELS,
} from "@/components/interviews/interview-badges";
import { AppShell } from "@/components/layout/app-shell";
import { ConsentDialog } from "@/components/proctoring/consent-dialog";
import { ActiveProctoringStrip } from "@/components/proctoring/monitoring-indicator";
import { PreflightCheck } from "@/components/proctoring/preflight-check";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useProctoring } from "@/hooks/use-proctoring";
import { useVoiceInterview } from "@/hooks/use-voice-interview";
import { extractApiError } from "@/lib/api-client";
import { unlockSharedAudioOutput } from "@/lib/interview-media";
import { interviewService } from "@/services/interview.service";
import { proctoringService } from "@/services/proctoring.service";
import type { InterviewSessionDetail } from "@/types/interview";

function newSubmissionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function InterviewRoomPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const sessionId = params?.id;

  const [session, setSession] = useState<InterviewSessionDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [autostartPending, setAutostartPending] = useState<boolean>(() => {
    if (typeof window === "undefined" || !sessionId) return false;
    return window.sessionStorage.getItem(`ivx_autostart_${sessionId}`) === "1";
  });

  const [submissionId, setSubmissionId] = useState<string>(() => newSubmissionId());
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
  const [isMutatingStatus, setIsMutatingStatus] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [selectedPolicyCode, setSelectedPolicyCode] = useState<string>("voice-interview-standard");
  const [isMutatingProctoring, setIsMutatingProctoring] = useState(false);
  const [isTestingSpeaker, setIsTestingSpeaker] = useState(false);
  const autostartTriggeredRef = useRef(false);
  const proctoringHydratedRef = useRef(false);
  const redirectedToResultsRef = useRef(false);

  const voice = useVoiceInterview({
    sessionId,
    session,
    onSessionUpdate: (updated) => {
      setSession(updated);
      if (updated.status !== "draft") {
        setAutostartPending(false);
        setIsMutatingStatus(false);
      }
      setIsSubmittingAnswer(false);
    },
    onErrorMessage: (msg) => {
      if (msg) setTurnError(msg);
      setAutostartPending(false);
      setIsMutatingStatus(false);
      setIsSubmittingAnswer(false);
    },
  });

  const proctoring = useProctoring({
    assessmentType: session?.placement_context ? "placement_interview" : "standalone_interview",
    interviewSessionId: sessionId ?? null,
    policyCode: selectedPolicyCode,
    enableCamera:
      selectedPolicyCode !== "voice-interview-standard" ||
      Boolean(
        session?.proctoring_summary?.policy_code &&
          session.proctoring_summary.policy_code !== "voice-interview-standard"
      ),
    enableAudio: true,
    externalAudioStream: voice.activeMicStream,
    suppressAudioDuringAiSpeech: voice.isAiSpeaking,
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

  useEffect(() => {
    const pid = session?.proctoring_summary?.id;
    if (!pid || proctoringHydratedRef.current) return;
    proctoringHydratedRef.current = true;
    void proctoringService
      .getSession(pid)
      .then((ps) => proctoring.setSession(ps))
      .catch(() => {});
  }, [proctoring, session?.proctoring_summary?.id]);

  // Fast single-hop startup from /interviews/new directly over live WebSocket
  useEffect(() => {
    if (!sessionId || !session || session.status !== "draft" || !voice.wsConnected) return;
    if (autostartTriggeredRef.current || typeof window === "undefined") return;
    const key = `ivx_autostart_${sessionId}`;
    if (window.sessionStorage.getItem(key) === "1") {
      setAutostartPending(true);
      setIsMutatingStatus(true);
      void voice.startInterviewVoice().then((sent) => {
        if (sent) {
          autostartTriggeredRef.current = true;
          window.sessionStorage.removeItem(key);
        }
      });
    }
  }, [session, sessionId, voice]);

  // Redirect cleanly to dedicated results & history route once completed or cancelled
  useEffect(() => {
    if (!sessionId || !session) return;
    if (session.status === "completed" || session.status === "cancelled") {
      if (redirectedToResultsRef.current) return;
      redirectedToResultsRef.current = true;
      void proctoring.completeMonitoring();
      void voice.exitFullscreen();
      router.replace(`/interviews/${sessionId}/results`);
    }
  }, [proctoring, router, session, sessionId, voice]);

  async function handleStart() {
    if (!sessionId) return;
    if (
      proctoring.session &&
      proctoring.session.consent_status !== "accepted" &&
      proctoring.session.consent_status !== "declined"
    ) {
      setTurnError("Please accept or decline proctoring consent before starting the interview.");
      return;
    }

    unlockSharedAudioOutput();
    void voice.enterFullscreen();

    if (proctoring.session?.consent_status === "accepted") {
      const startedProctor = await proctoring.startMonitoring(false);
      if (!startedProctor || startedProctor.status !== "active") {
        void voice.exitFullscreen();
        setTurnError(
          proctoring.errorMessage ||
            "Required proctoring permissions are unavailable for the selected policy."
        );
        return;
      }
    }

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

  async function handleTestSpeaker() {
    if (typeof window === "undefined") return;
    unlockSharedAudioOutput();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      toast.error("Speaker audio playback is unavailable in this browser.");
      return;
    }
    setIsTestingSpeaker(true);
    try {
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      const now = ctx.currentTime;
      const playNote = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };
      playNote(523.25, 0, 0.16);
      playNote(659.25, 0.18, 0.22);
      toast.success("Played speaker test chime. Confirm you can hear it cleanly.");
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
        setIsTestingSpeaker(false);
      }, 480);
    } catch {
      setIsTestingSpeaker(false);
      toast.error("Unable to play speaker test audio. Check system volume or browser autoplay settings.");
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
        void voice.exitFullscreen();
        toast.success("Interview completed!");
        router.replace(`/interviews/${sessionId}/results`);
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
    await proctoring.completeMonitoring();
    if (voice.wsConnected && (await voice.endInterviewVoice())) {
      toast.success("Interview completed.");
      return;
    }
    try {
      const updated = await interviewService.endSession(sessionId);
      setSession(updated);
      void voice.exitFullscreen();
      toast.success("Interview completed.");
      router.replace(`/interviews/${sessionId}/results`);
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
      router.replace(`/interviews/${sessionId}/results`);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to cancel interview.");
      toast.error(message);
    } finally {
      setIsMutatingStatus(false);
    }
  }

  // Dedicated Distraction-Free Layout during active/paused interviews (and autostart launch)
  const isStudioMode =
    autostartPending ||
    session?.status === "active" ||
    session?.status === "paused";

  if (isStudioMode) {
    return (
      <ProtectedRoute>
        {session ? (
          <ActiveInterviewStudio
            session={session}
            candidateName={user?.full_name || "Candidate"}
            candidateAvatarUrl={user?.profile?.profile_image}
            voiceState={voice.voiceState}
            wsConnected={voice.wsConnected}
            reconnectAttempt={voice.reconnectAttempt}
            micPermission={voice.micPermission}
            micLabel={voice.micLabel}
            micInputWarning={voice.micInputWarning}
            isMicMuted={voice.isMicMuted}
            speechDetected={voice.speechDetected}
            audioLevel={voice.audioLevel}
            aiAudioLevel={voice.aiAudioLevel}
            silenceThresholdMs={voice.silenceThresholdMs}
            silenceCountdownMs={voice.silenceCountdownMs}
            liveAiTranscript={voice.liveAiTranscript}
            isAiSpeaking={voice.isAiSpeaking}
            voiceError={voice.voiceError}
            turnError={turnError}
            isFullscreen={voice.isFullscreen}
            fullscreenExitedAt={voice.fullscreenExitedAt}
            fullscreenError={voice.fullscreenError}
            isMutatingStatus={isMutatingStatus}
            isSubmittingAnswer={isSubmittingAnswer}
            confirmEnd={confirmEnd}
            candidateFinalText={voice.candidateFinalText}
            candidateInterimText={voice.candidateInterimText}
            onChangeCandidateFinalText={voice.setCandidateFinalText}
            onEnterFullscreen={() => void voice.enterFullscreen()}
            onToggleMic={() => void voice.toggleMic()}
            onPause={() => void handlePause()}
            onResume={() => void handleResume()}
            onRequestEndConfirm={() => setConfirmEnd(true)}
            onCancelEndConfirm={() => setConfirmEnd(false)}
            onConfirmEnd={() => void handleEndInterview()}
            onSubmitRecoveryAnswer={(txt) => void handleVoiceOrHttpAnswer(txt)}
            onRetryPendingTurn={() => void handleRetryTurn()}
            proctoringBar={
              <ActiveProctoringStrip
                active={proctoring.session?.status === "active"}
                faceState={proctoring.camera.faceState}
                faceCount={proctoring.camera.faceCount}
                faceConfidence={proctoring.camera.confidence}
                audioState={proctoring.audio.activityState}
                isFullscreen={proctoring.isFullscreen || voice.isFullscreen}
                cameraStream={proctoring.camera.cameraStream}
                attachVideoElement={proctoring.camera.attachVideoElement}
                warning={proctoring.activeWarning}
                onDismissWarning={proctoring.dismissWarning}
                onEnterFullscreen={() => void voice.enterFullscreen()}
              />
            }
          />
        ) : (
          <div
            data-testid="active-interview-studio"
            className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 text-slate-200"
          >
            <Loader2 className="h-7 w-7 animate-spin text-sky-400" aria-hidden="true" />
            <p className="text-sm font-medium">Entering Interview Studio...</p>
          </div>
        )}
      </ProtectedRoute>
    );
  }

  // Pre-Interview Readiness Screen (uses normal AppShell layout)
  const meterPct = Math.min(100, Math.max(0, Math.round(voice.audioLevel * 100)));
  const whisperAvailable = voice.voiceHealth?.stt?.providers?.local_whisper?.available ?? true;
  const voskAvailable = voice.voiceHealth?.stt?.providers?.local_vosk?.available ?? true;

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm" className="text-slate-300">
              <Link href="/interviews">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Interviews
              </Link>
            </Button>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
              Loading interview preparation screen...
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
          ) : session.status === "completed" || session.status === "cancelled" ? (
            <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
              Opening interview results...
            </div>
          ) : (
            <>
              <section className="space-y-2 rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <InterviewStatusBadge status={session.status} />
                  <Badge variant="outline">
                    {INTERVIEW_TYPE_LABELS[session.interview_type]}
                  </Badge>
                  <Badge variant="secondary">{PERSONA_LABELS[session.persona]}</Badge>
                  <Badge variant="outline" className="capitalize">
                    {session.initial_difficulty}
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
              </section>

              {/* Device & Speech Readiness Verification */}
              <Card className="border-slate-800/90 bg-slate-900/75">
                <CardHeader>
                  <CardTitle className="text-base">Audio &amp; Speech Readiness</CardTitle>
                  <CardDescription>
                    Verify your microphone and speakers before entering fullscreen studio mode.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={voice.wsConnected ? "success" : "outline"}
                        className={`gap-1.5 ${!voice.wsConnected ? "border-amber-500/40 text-amber-200" : ""}`}
                      >
                        {voice.wsConnected ? (
                          <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {voice.wsConnected ? "Voice Ready" : "Connecting..."}
                      </Badge>

                      <Badge
                        variant={voice.micPermission === "granted" ? "success" : "outline"}
                        className={`gap-1.5 ${
                          voice.micPermission === "denied" || voice.micPermission === "unsupported"
                            ? "border-red-500/40 text-red-200"
                            : ""
                        }`}
                      >
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        Mic:{" "}
                        {voice.micPermission === "granted"
                          ? voice.micLabel || "Ready"
                          : voice.micPermission === "denied"
                            ? "Denied"
                            : voice.micPermission === "unsupported"
                              ? "Unsupported"
                              : "Not Checked"}
                      </Badge>

                      <Badge variant={voice.speakerReady ? "secondary" : "outline"} className="gap-1.5">
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Speaker: {voice.speakerReady ? "Ready" : "Unavailable"}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void voice.checkMediaDevices()}
                      >
                        Check Mic &amp; Speakers
                      </Button>
                      <Button
                        type="button"
                        variant={voice.isMicTesting ? "destructive" : "outline"}
                        size="sm"
                        onClick={() => void voice.toggleMicTest()}
                      >
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        {voice.isMicTesting ? "Stop Mic Test" : "Test Microphone"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isTestingSpeaker}
                        onClick={() => void handleTestSpeaker()}
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isTestingSpeaker ? "Playing Chime..." : "Test Speaker"}
                      </Button>
                    </div>
                  </div>

                  {voice.micPermission === "denied" || voice.micPermission === "unsupported" ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
                    >
                      <p className="font-medium">
                        {voice.micPermission === "denied"
                          ? "Microphone permission was denied."
                          : "Microphone capture is not supported in this browser."}
                      </p>
                      <p className="mt-1 opacity-90">
                        To enable voice input, click the site settings/lock icon in your browser
                        address bar, allow Microphone access, and select &ldquo;Check Mic &amp;
                        Speakers&rdquo; again &mdash; or proceed using the written recovery answer
                        option during the interview.
                      </p>
                    </div>
                  ) : null}

                  {voice.isMicTesting ? (
                    <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-slate-950/70 p-3">
                      <div className="flex items-center justify-between text-[11px] text-emerald-300">
                        <span>Live Microphone Test ({voice.micLabel || "Default Mic"})</span>
                        <span>{meterPct}% input</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-75"
                          style={{ width: `${meterPct}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-4 border-t border-slate-800/80 pt-3 text-xs text-slate-300">
                    {voice.audioInputDevices.length > 0 ? (
                      <div className="flex items-center gap-2">
                        <Label htmlFor="mic-device-select" className="text-xs text-slate-400">
                          Microphone:
                        </Label>
                        <select
                          id="mic-device-select"
                          value={voice.selectedMicId}
                          onChange={(e) => voice.setSelectedMicId(e.target.value)}
                          className="max-w-[220px] truncate rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
                        >
                          {voice.audioInputDevices.map((dev) => (
                            <option key={dev.deviceId} value={dev.deviceId}>
                              {dev.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    <div className="flex items-center gap-2">
                      <Label htmlFor="stt-mode-select" className="text-xs text-slate-400">
                        Speech Engine:
                      </Label>
                      <select
                        id="stt-mode-select"
                        value={voice.selectedSttMode}
                        onChange={(e) =>
                          voice.setSelectedSttMode(
                            e.target.value as "local_whisper" | "local_vosk" | "browser_web_speech"
                          )
                        }
                        className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
                      >
                        <option value="local_whisper" disabled={!whisperAvailable}>
                          Local Whisper (High Accuracy, Private)
                        </option>
                        <option value="local_vosk" disabled={!voskAvailable}>
                          Local Vosk (Streaming, Private)
                        </option>
                        <option
                          value="browser_web_speech"
                          disabled={!voice.browserSpeechSupported}
                        >
                          Browser SpeechRecognition{" "}
                          {!voice.browserSpeechSupported ? "(Unsupported)" : "(Cloud)"}
                        </option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <Label htmlFor="silence-threshold-select" className="text-xs text-slate-400">
                        Auto-Submit Pause:
                      </Label>
                      <select
                        id="silence-threshold-select"
                        value={String(voice.silenceThresholdMs)}
                        onChange={(e) => voice.setSilenceThresholdMs(Number(e.target.value))}
                        className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                      >
                        <option value="1800">1.8s (Fast)</option>
                        <option value="2000">2.0s (Balanced)</option>
                        <option value="2500">2.5s (Thoughtful)</option>
                        <option value="3000">3.0s (Slow Pauses)</option>
                      </select>
                    </div>
                  </div>

                  <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    {voice.selectedSttMode === "browser_web_speech"
                      ? "Browser Speech API sends audio to browser vendor; raw recordings are not stored."
                      : "Audio is processed locally in RAM and raw recordings are never saved."}
                  </p>
                </CardContent>
              </Card>

              {/* Phase 7: Optional / Policy-Enforced Proctoring Consent & Pre-flight Check */}
              <Card className="border-slate-800/90 bg-slate-900/75" data-testid="interview-proctoring-setup">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">Assessment Integrity &amp; Proctoring (Optional)</CardTitle>
                      <CardDescription>
                        Enable privacy-first browser focus, fullscreen, and local camera/audio checks
                        with full consent disclosure.
                      </CardDescription>
                    </div>
                    {!proctoring.session ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Proctoring policy"
                          value={selectedPolicyCode}
                          onChange={(e) => setSelectedPolicyCode(e.target.value)}
                          className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                        >
                          <option value="voice-interview-standard">Voice Interview Standard</option>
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

              {turnError || voice.voiceError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{turnError || voice.voiceError}</span>
                </div>
              ) : null}

              {/* Interview Preparation Summary */}
              <Card className="border-slate-800/90 bg-slate-900/75">
                <CardHeader>
                  <CardTitle>Interview Preparation Summary</CardTitle>
                  <CardDescription>
                    Clicking Start Interview enters distraction-free fullscreen studio mode and
                    begins with the interviewer&apos;s opening question.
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
                        {voice.selectedSttMode === "local_whisper"
                          ? "Local Whisper"
                          : voice.selectedSttMode === "local_vosk"
                            ? "Local Vosk"
                            : "Browser Speech"}
                      </p>
                    </div>
                  </div>
                  {(session.focus_topics || []).length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {session.focus_topics.map((topic) => (
                        <Badge key={topic} variant="secondary">
                          {topic}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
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
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
