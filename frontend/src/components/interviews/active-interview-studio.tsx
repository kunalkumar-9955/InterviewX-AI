"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  User as UserIcon,
  Wifi,
  WifiOff,
} from "lucide-react";

import {
  INTERVIEW_TYPE_LABELS,
  PERSONA_LABELS,
} from "@/components/interviews/interview-badges";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { InterviewSessionDetail } from "@/types/interview";
import type { DevicePermissionState, VoiceState } from "@/types/voice";

interface ActiveInterviewStudioProps {
  session: InterviewSessionDetail;
  candidateName: string;
  candidateAvatarUrl?: string | null;
  voiceState: VoiceState;
  wsConnected: boolean;
  reconnectAttempt: number;
  micPermission: DevicePermissionState;
  micLabel: string | null;
  micInputWarning: string | null;
  isMicMuted: boolean;
  speechDetected: boolean;
  audioLevel: number;
  aiAudioLevel: number;
  silenceThresholdMs: number;
  silenceCountdownMs: number;
  liveAiTranscript: string;
  isAiSpeaking: boolean;
  voiceError: string | null;
  turnError: string | null;
  isFullscreen: boolean;
  fullscreenExitedAt: string | null;
  fullscreenError: string | null;
  isMutatingStatus: boolean;
  isSubmittingAnswer: boolean;
  confirmEnd: boolean;
  candidateFinalText: string;
  candidateInterimText: string;
  onChangeCandidateFinalText: (text: string) => void;
  onEnterFullscreen: () => void;
  onToggleMic: () => void;
  onPause: () => void;
  onResume: () => void;
  onRequestEndConfirm: () => void;
  onCancelEndConfirm: () => void;
  onConfirmEnd: () => void;
  onSubmitRecoveryAnswer: (text: string) => void;
  onRetryPendingTurn: () => void;
  proctoringBar?: React.ReactNode;
}

const VOICE_STATUS_TEXT: Record<VoiceState, string> = {
  idle: "Waiting for AI",
  checking_permissions: "Checking Microphone",
  connecting: "Connecting",
  ready: "Waiting for AI",
  ai_thinking: "Waiting for AI",
  preparing_audio: "Preparing Voice",
  ai_speaking: "AI Speaking",
  candidate_listening: "Listening",
  speech_detected: "Speech Detected",
  processing_answer: "Processing Answer",
  candidate_reviewing: "Processing Answer",
  submitting_answer: "Processing Answer",
  answer_submitted: "Answer Submitted",
  reconnecting: "Reconnecting...",
  paused: "Paused",
  completed: "Completed",
  recognition_error: "Recognition Error",
  error: "Recognition Error",
};

const WAVE_FACTORS = [0.42, 0.72, 1.0, 0.84, 0.62, 0.88, 0.48];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ActiveInterviewStudio({
  session,
  candidateName,
  candidateAvatarUrl,
  voiceState,
  wsConnected,
  reconnectAttempt,
  micPermission,
  micLabel,
  micInputWarning,
  isMicMuted,
  speechDetected,
  audioLevel,
  aiAudioLevel,
  silenceThresholdMs,
  silenceCountdownMs,
  liveAiTranscript,
  isAiSpeaking,
  voiceError,
  turnError,
  isFullscreen,
  fullscreenExitedAt,
  fullscreenError,
  isMutatingStatus,
  isSubmittingAnswer,
  confirmEnd,
  candidateFinalText,
  candidateInterimText,
  onChangeCandidateFinalText,
  onEnterFullscreen,
  onToggleMic,
  onPause,
  onResume,
  onRequestEndConfirm,
  onCancelEndConfirm,
  onConfirmEnd,
  onSubmitRecoveryAnswer,
  onRetryPendingTurn,
  proctoringBar,
}: ActiveInterviewStudioProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() => {
    if (!session.started_at) return 0;
    const diff = Math.floor((Date.now() - new Date(session.started_at).getTime()) / 1000);
    return Math.max(0, Number.isFinite(diff) ? diff : 0);
  });

  useEffect(() => {
    if (session.status !== "active") return;
    const interval = setInterval(() => {
      if (session.started_at) {
        const diff = Math.floor((Date.now() - new Date(session.started_at).getTime()) / 1000);
        setElapsedSeconds(Math.max(0, Number.isFinite(diff) ? diff : 0));
      } else {
        setElapsedSeconds((prev) => prev + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [session.started_at, session.status]);

  const isBusy =
    voiceState === "ai_thinking" ||
    voiceState === "submitting_answer" ||
    voiceState === "processing_answer" ||
    voiceState === "preparing_audio";
  const isActive = session.status === "active";
  const meterPct = Math.min(100, Math.max(0, Math.round(audioLevel * 100)));
  const effectiveAiEnergy = isAiSpeaking ? Math.max(0.18, aiAudioLevel) : 0;
  const questionDisplayed = liveAiTranscript || session.current_question || "";
  const isRecognitionOrMicError =
    voiceState === "recognition_error" ||
    voiceState === "error" ||
    micPermission === "denied" ||
    micPermission === "unsupported" ||
    Boolean(voiceError) ||
    Boolean(turnError) ||
    session.has_pending_answer;

  return (
    <div
      data-testid="active-interview-studio"
      className="flex min-h-screen flex-col bg-slate-950 text-slate-100"
    >
      {/* Minimal Distraction-Free Studio Header (NO global navigation) */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-sky-500/30 bg-sky-500/15 text-xs font-bold text-sky-400">
                IX
              </span>
              <span className="hidden text-sm font-semibold tracking-tight text-slate-100 sm:inline">
                InterviewX <span className="text-sky-400">AI</span>
              </span>
            </div>

            <span className="hidden h-4 w-px bg-slate-800 sm:inline-block" aria-hidden="true" />

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-semibold text-slate-50 sm:text-base">
                  {session.target_role}
                </h1>
                <Badge variant="outline" className="text-[11px]">
                  {INTERVIEW_TYPE_LABELS[session.interview_type]}
                </Badge>
                <span className="text-xs font-medium text-slate-300">
                  Question {Math.max(1, session.question_count)} of {session.max_questions}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span
              aria-label="Elapsed interview time"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-xs font-mono text-slate-200"
            >
              <Clock className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              {formatElapsed(elapsedSeconds)}
            </span>

            <Badge
              variant={wsConnected ? "success" : "outline"}
              className={`gap-1 text-[11px] ${!wsConnected ? "border-amber-500/40 text-amber-200" : ""}`}
            >
              {wsConnected ? (
                <Wifi className="h-3 w-3" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              )}
              {voiceState === "reconnecting"
                ? `Reconnecting (${reconnectAttempt})`
                : wsConnected
                  ? "Connected"
                  : "Offline"}
            </Badge>

            <Badge
              variant={isAiSpeaking ? "success" : "secondary"}
              className="hidden text-[11px] sm:inline-flex"
            >
              {VOICE_STATUS_TEXT[voiceState]}
            </Badge>

            {isFullscreen ? (
              <Badge
                variant="outline"
                className="hidden border-emerald-500/30 text-[11px] text-emerald-300 md:inline-flex"
              >
                Fullscreen Active
              </Badge>
            ) : null}

            {session.status === "active" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isMutatingStatus || isSubmittingAnswer}
                onClick={onPause}
                className="h-8 border-slate-700 px-2.5 text-xs"
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </Button>
            ) : session.status === "paused" ? (
              <Button
                type="button"
                size="sm"
                disabled={isMutatingStatus}
                onClick={onResume}
                className="h-8 px-2.5 text-xs"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Resume
              </Button>
            ) : null}

            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isMutatingStatus || isSubmittingAnswer}
              onClick={onRequestEndConfirm}
              className="h-8 px-3 text-xs"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              End Interview
            </Button>
          </div>
        </div>
      </header>

      {/* Main Two-Participant Interview Stage */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-5 px-4 py-6 sm:px-6 sm:py-8">
        {/* Unexpected Fullscreen Exit / Blocked Banner (no Exit Fullscreen button!) */}
        {proctoringBar ?? null}
        {fullscreenExitedAt && isActive ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2 text-xs text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                Fullscreen mode exited at {fullscreenExitedAt}. Re-enter fullscreen to keep the
                interview focused.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onEnterFullscreen}
              className="shrink-0 border-amber-400/50 text-amber-100 hover:bg-amber-500/20"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              Re-enter Fullscreen
            </Button>
          </div>
        ) : fullscreenError && isActive && !isFullscreen ? (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="text-xs text-sky-200">{fullscreenError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onEnterFullscreen}
              className="shrink-0"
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
              End this interview now and view your results summary?
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isMutatingStatus}
                onClick={onCancelEndConfirm}
              >
                Continue Interview
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isMutatingStatus}
                onClick={onConfirmEnd}
              >
                {isMutatingStatus ? "Ending..." : "Confirm End Interview"}
              </Button>
            </div>
          </div>
        ) : null}

        {session.status === "paused" ? (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
          >
            <span>Interview is currently paused. Microphone and audio output are off.</span>
            <Badge variant="outline" className="border-amber-400/40 text-amber-200">
              Paused
            </Badge>
          </div>
        ) : null}

        {/* Centered 2-Participant Interview Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Participant 1: AI Interviewer (Primary Focus) */}
          <section
            aria-label="AI Interviewer Workspace"
            className={`lg:col-span-7 flex flex-col justify-between rounded-2xl border p-6 sm:p-7 transition-colors ${
              isAiSpeaking
                ? "border-sky-500/70 bg-slate-900/90 shadow-xl shadow-sky-950/30"
                : "border-slate-800/90 bg-slate-900/70"
            }`}
          >
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition-shadow ${
                      isAiSpeaking
                        ? "border-sky-400/60 bg-sky-500/20 text-sky-300 ring-4 ring-sky-500/15"
                        : "border-slate-700 bg-slate-800/90 text-slate-300"
                    }`}
                  >
                    <Bot className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-sky-400">
                      AI Interviewer
                    </p>
                    <h2 className="text-lg font-semibold text-slate-50">
                      {PERSONA_LABELS[session.persona]}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Badge
                    variant={isAiSpeaking ? "success" : "secondary"}
                    className="text-xs"
                  >
                    {isAiSpeaking
                      ? "AI Speaking"
                      : voiceState === "preparing_audio" || voiceState === "ai_thinking"
                        ? "Waiting for AI"
                        : !isMicMuted
                          ? "Listening"
                          : VOICE_STATUS_TEXT[voiceState]}
                  </Badge>

                  {/* Real Audio-Driven Speaking Visualization */}
                  <div
                    aria-label={isAiSpeaking ? "AI speaking audio activity" : "AI audio idle"}
                    className="flex h-8 items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5"
                  >
                    {WAVE_FACTORS.map((factor, idx) => {
                      const heightPct = isAiSpeaking
                        ? Math.max(18, Math.min(100, Math.round(effectiveAiEnergy * factor * 100)))
                        : 14;
                      return (
                        <span
                          key={idx}
                          className={`w-1 rounded-full transition-all duration-75 ${
                            isAiSpeaking ? "bg-sky-400" : "bg-slate-700"
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Single Prominent Spoken Question Presentation */}
              <div
                aria-live="polite"
                className="min-h-[180px] rounded-xl border border-slate-800/90 bg-slate-950/80 p-5 sm:p-6 flex flex-col justify-center"
              >
                {voiceState === "ai_thinking" || (!questionDisplayed && isActive) ? (
                  <div className="flex items-center gap-3 text-base text-sky-200">
                    <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
                    <span>Generating response and preparing next question...</span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                      <span>Current Question</span>
                      {voiceState === "preparing_audio" ? (
                        <span className="inline-flex items-center gap-1.5 text-sky-300">
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          Preparing voice...
                        </span>
                      ) : isAiSpeaking ? (
                        <span className="text-emerald-300">Speaking live</span>
                      ) : null}
                    </div>
                    <p
                      data-testid="active-ai-question"
                      className="text-lg leading-relaxed text-slate-50 sm:text-xl"
                    >
                      {questionDisplayed}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {session.status === "active" && !isAiSpeaking ? (
              <p className="mt-4 text-xs text-slate-400">
                {!isMicMuted
                  ? "Speak your answer naturally—your response submits automatically after a brief pause."
                  : "Audio will resume listening once preparation finishes."}
              </p>
            ) : null}
          </section>

          {/* Participant 2: Candidate Workspace */}
          <section
            aria-label="Candidate Workspace"
            className={`lg:col-span-5 flex flex-col justify-between rounded-2xl border p-6 sm:p-7 transition-colors ${
              speechDetected
                ? "border-emerald-400/80 bg-slate-900/95 shadow-xl shadow-emerald-950/25"
                : !isMicMuted
                  ? "border-emerald-500/45 bg-slate-900/85"
                  : "border-slate-800/90 bg-slate-900/70"
            }`}
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar className="h-11 w-11 border border-slate-700">
                    {candidateAvatarUrl ? (
                      <AvatarImage src={candidateAvatarUrl} alt={candidateName} />
                    ) : null}
                    <AvatarFallback className="bg-slate-800 text-slate-200">
                      {getInitials(candidateName)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                      Candidate
                    </p>
                    <h2 className="text-base font-semibold text-slate-50">{candidateName}</h2>
                    <p className="text-[11px] text-slate-400 truncate max-w-[200px]">
                      {micPermission === "granted"
                        ? micLabel || "Microphone connected"
                        : micPermission === "denied"
                          ? "Microphone denied"
                          : micPermission === "unsupported"
                            ? "Microphone unavailable"
                            : "Microphone standby"}
                    </p>
                  </div>
                </div>

                <Badge
                  variant={
                    voiceState === "recognition_error" || voiceState === "error"
                      ? "outline"
                      : speechDetected || voiceState === "answer_submitted" || !isMicMuted
                        ? "success"
                        : "secondary"
                  }
                  className={`shrink-0 ${
                    voiceState === "recognition_error" || voiceState === "error"
                      ? "border-red-500/50 text-red-200"
                      : ""
                  }`}
                >
                  {VOICE_STATUS_TEXT[voiceState]}
                </Badge>
              </div>

              {/* Real RMS Microphone Level Meter */}
              <div className="space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-950/70 p-3">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    {!isMicMuted ? (
                      <Mic className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <MicOff className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    )}
                    {!isMicMuted
                      ? speechDetected
                        ? silenceCountdownMs > 0
                          ? `Finalizing in ${(silenceCountdownMs / 1000).toFixed(1)}s...`
                          : `Speech Detected (${(silenceThresholdMs / 1000).toFixed(1)}s pause submits)`
                        : "Listening for your answer..."
                      : "Microphone paused"}
                  </span>
                  <span>{!isMicMuted ? `${meterPct}%` : "0%"}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    data-testid="mic-audio-meter"
                    className={`h-full transition-all duration-75 ${
                      !isMicMuted && meterPct > 8 ? "bg-emerald-500" : "bg-slate-600"
                    }`}
                    style={{ width: `${!isMicMuted ? meterPct : 0}%` }}
                  />
                </div>
              </div>

              {micInputWarning ? (
                <div
                  role="status"
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200"
                >
                  {micInputWarning}
                </div>
              ) : null}

              {/* Processing / Submitted Confirmation */}
              {voiceState === "processing_answer" || voiceState === "submitting_answer" ? (
                <div className="flex items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-200">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                  <span>Processing speech transcript and submitting...</span>
                </div>
              ) : voiceState === "answer_submitted" ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Answer submitted automatically.</span>
                </div>
              ) : null}

              {/* Live Compact Transcript */}
              <div
                aria-live="polite"
                className="max-h-44 min-h-[112px] overflow-y-auto rounded-xl border border-slate-800/90 bg-slate-950/80 p-4 text-sm"
              >
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Live Transcript
                </p>
                {candidateFinalText || candidateInterimText ? (
                  <p
                    data-testid="live-candidate-transcript"
                    className="leading-relaxed text-slate-100"
                  >
                    {candidateFinalText}
                    {candidateInterimText ? (
                      <span className="italic text-slate-400">
                        {candidateFinalText ? " " : ""}
                        {candidateInterimText}
                      </span>
                    ) : null}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    {!isMicMuted
                      ? "Speak naturally — your words will appear here."
                      : "Waiting for microphone turn."}
                  </p>
                )}
              </div>

              {/* Recovery Controls ONLY when an actual error or denied mic occurs */}
              {voiceError || turnError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{turnError || voiceError}</span>
                </div>
              ) : null}

              {session.has_pending_answer ? (
                <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                      aria-hidden="true"
                    />
                    <span>Your answer is saved safely. Retry to generate the next AI response.</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSubmittingAnswer || !isActive}
                    onClick={onRetryPendingTurn}
                    className="self-end"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isSubmittingAnswer ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    Retry AI Response
                  </Button>
                </div>
              ) : null}

              {isRecognitionOrMicError && !session.has_pending_answer ? (
                <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5">
                  <Label htmlFor="candidate-recovery-input" className="text-xs text-amber-200">
                    Speech Recovery Input
                  </Label>
                  <Textarea
                    id="candidate-recovery-input"
                    aria-label="Recovery interview answer"
                    rows={3}
                    disabled={!isActive || isBusy}
                    value={candidateFinalText}
                    onChange={(e) => onChangeCandidateFinalText(e.target.value)}
                    placeholder="Type or edit your response to recover from microphone/STT failure..."
                  />
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!isActive || isBusy || candidateFinalText.trim().length < 2}
                      onClick={() => onSubmitRecoveryAnswer(candidateFinalText)}
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      Submit Recovery Answer
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
              <Button
                type="button"
                variant={isMicMuted ? "outline" : "secondary"}
                size="sm"
                disabled={!isActive || isBusy}
                onClick={onToggleMic}
                className="text-xs"
              >
                {isMicMuted ? (
                  <>
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    Unmute Mic
                  </>
                ) : (
                  <>
                    <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Mute Mic
                  </>
                )}
              </Button>
              <span className="text-[11px] text-slate-500">
                <UserIcon className="mr-1 inline h-3 w-3" aria-hidden="true" />
                Voice auto-submits on silence
              </span>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
