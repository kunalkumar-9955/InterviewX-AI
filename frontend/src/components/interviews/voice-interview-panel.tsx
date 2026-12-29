"use client";

import React, { useEffect, useRef } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  User as UserIcon,
  Video,
  VideoOff,
  Volume2,
  Wifi,
  WifiOff,
} from "lucide-react";

import { PERSONA_LABELS } from "@/components/interviews/interview-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { InterviewSessionDetail } from "@/types/interview";
import type {
  AudioInputDeviceInfo,
  DevicePermissionState,
  TranscriptSegmentItem,
  VoiceHealthStatus,
  VoiceState,
} from "@/types/voice";

interface VoiceInterviewPanelProps {
  session: InterviewSessionDetail;
  voiceState: VoiceState;
  wsConnected: boolean;
  reconnectAttempt: number;
  micPermission: DevicePermissionState;
  micLabel: string | null;
  audioInputDevices: AudioInputDeviceInfo[];
  selectedMicId: string;
  onSelectMicId: (deviceId: string) => void;
  isMicTesting: boolean;
  onToggleMicTest: () => void;
  micInputWarning: string | null;
  speakerReady: boolean;
  browserSpeechSupported: boolean;
  voiceHealth: VoiceHealthStatus | null;
  selectedSttMode: "local_whisper" | "local_vosk" | "browser_web_speech";
  onChangeSttMode: (mode: "local_whisper" | "local_vosk" | "browser_web_speech") => void;
  autoListenAfterQuestion: boolean;
  onToggleAutoListen: (enabled: boolean) => void;
  silenceThresholdMs: number;
  onChangeSilenceThresholdMs: (ms: number) => void;
  silenceCountdownMs: number;
  isMicMuted: boolean;
  speechDetected: boolean;
  audioLevel: number;
  aiAudioLevel?: number;
  silenceSeconds: number;
  isTabHidden: boolean;
  liveAiTranscript: string;
  isAiSpeaking: boolean;
  activeTtsProvider: string | null;
  activeVoiceName: string | null;
  candidateFinalText: string;
  onChangeCandidateFinalText: (text: string) => void;
  candidateInterimText: string;
  transcriptHistory: TranscriptSegmentItem[];
  voiceError: string | null;
  cameraEnabled: boolean;
  cameraStream: MediaStream | null;
  onCheckDevices: () => void;
  onToggleMic: () => void;
  onRepeatQuestion: () => void;
  onStopAiAudio: () => void;
  onSubmitRecoveryAnswer: (explicitText?: string) => void;
  onToggleCamera: () => void;
}

const VOICE_STATE_LABEL: Record<VoiceState, string> = {
  idle: "Waiting for AI",
  checking_permissions: "Checking Devices",
  connecting: "Waiting for AI",
  ready: "Waiting for AI",
  ai_thinking: "Waiting for AI",
  preparing_audio: "Waiting for AI",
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

const WAVE_FACTORS = [0.45, 0.78, 1.0, 0.85, 0.62, 0.9, 0.5];

export function VoiceInterviewPanel({
  session,
  voiceState,
  wsConnected,
  reconnectAttempt,
  micPermission,
  micLabel,
  audioInputDevices,
  selectedMicId,
  onSelectMicId,
  isMicTesting,
  onToggleMicTest,
  micInputWarning,
  speakerReady,
  browserSpeechSupported,
  voiceHealth,
  selectedSttMode,
  onChangeSttMode,
  autoListenAfterQuestion,
  onToggleAutoListen,
  silenceThresholdMs,
  onChangeSilenceThresholdMs,
  silenceCountdownMs,
  isMicMuted,
  speechDetected,
  audioLevel,
  aiAudioLevel = 0,
  silenceSeconds,
  isTabHidden,
  liveAiTranscript,
  isAiSpeaking,
  activeTtsProvider,
  activeVoiceName,
  candidateFinalText,
  onChangeCandidateFinalText,
  candidateInterimText,
  transcriptHistory,
  voiceError,
  cameraEnabled,
  cameraStream,
  onCheckDevices,
  onToggleMic,
  onRepeatQuestion,
  onStopAiAudio,
  onSubmitRecoveryAnswer,
  onToggleCamera,
}: VoiceInterviewPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = cameraStream;
    }
  }, [cameraStream]);

  const isBusy =
    voiceState === "ai_thinking" ||
    voiceState === "submitting_answer" ||
    voiceState === "processing_answer" ||
    voiceState === "preparing_audio";
  const isActiveSession = session.status === "active";
  const meterPct = Math.min(100, Math.max(0, Math.round(audioLevel * 100)));
  const effectiveAiEnergy = isAiSpeaking ? Math.max(0.18, aiAudioLevel) : 0;
  const isAudioActiveForMeter = !isMicMuted || isMicTesting;

  const isRecognitionOrMicError =
    voiceState === "recognition_error" ||
    voiceState === "error" ||
    micPermission === "denied" ||
    micPermission === "unsupported" ||
    Boolean(voiceError) ||
    session.has_pending_answer;

  const whisperAvailable = voiceHealth?.stt?.providers?.local_whisper?.available ?? true;
  const voskAvailable = voiceHealth?.stt?.providers?.local_vosk?.available ?? true;
  const isExternalStt = selectedSttMode === "browser_web_speech";

  return (
    <div className="space-y-5">
      {/* Studio Audio & Connection Status Strip */}
      <Card className="border-slate-800/90 bg-slate-900/75 shadow-sm">
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={wsConnected ? "success" : "outline"}
                className={`gap-1.5 ${!wsConnected ? "border-amber-500/40 text-amber-200" : ""}`}
              >
                {wsConnected ? (
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {voiceState === "reconnecting"
                  ? `Reconnecting (${reconnectAttempt})`
                  : wsConnected
                    ? "Live Voice Connected"
                    : "WebSocket Offline"}
              </Badge>

              <Badge
                variant={micPermission === "granted" ? "success" : "outline"}
                className={`gap-1.5 ${
                  micPermission === "denied" || micPermission === "unsupported"
                    ? "border-red-500/40 text-red-200"
                    : ""
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                Mic:{" "}
                {micPermission === "granted"
                  ? micLabel || "Ready"
                  : micPermission === "checking"
                    ? "Checking..."
                    : micPermission === "denied"
                      ? "Denied"
                      : micPermission === "unsupported"
                        ? "Unsupported"
                        : "Not Checked"}
              </Badge>

              <Badge
                variant={speakerReady ? "secondary" : "outline"}
                className={`gap-1.5 ${!speakerReady ? "border-amber-500/40 text-amber-200" : ""}`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Speaker: {speakerReady ? "Ready" : "Unavailable"}
              </Badge>

              <Badge
                variant={
                  voiceState === "recognition_error" || voiceState === "error"
                    ? "outline"
                    : voiceState === "speech_detected" ||
                        voiceState === "answer_submitted" ||
                        isAiSpeaking ||
                        !isMicMuted
                      ? "success"
                      : "default"
                }
                className={`gap-1.5 ${
                  voiceState === "recognition_error" || voiceState === "error"
                    ? "border-red-500/50 text-red-200"
                    : ""
                }`}
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                {VOICE_STATE_LABEL[voiceState]}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onCheckDevices}>
                Check Mic &amp; Speakers
              </Button>
              <Button
                type="button"
                variant={isMicTesting ? "destructive" : "outline"}
                size="sm"
                disabled={!isMicMuted && !isMicTesting}
                onClick={onToggleMicTest}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                {isMicTesting ? "Stop Mic Test" : "Test Microphone"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onToggleCamera}
                aria-label={
                  cameraEnabled ? "Disable local camera preview" : "Enable local camera preview"
                }
              >
                {cameraEnabled ? (
                  <>
                    <VideoOff className="h-4 w-4" aria-hidden="true" />
                    Hide Camera
                  </>
                ) : (
                  <>
                    <Video className="h-4 w-4" aria-hidden="true" />
                    Camera Preview
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-4">
              {audioInputDevices.length > 0 ? (
                <div className="flex items-center gap-2">
                  <Label htmlFor="mic-device-select" className="text-xs text-slate-400">
                    Microphone:
                  </Label>
                  <select
                    id="mic-device-select"
                    value={selectedMicId}
                    onChange={(e) => onSelectMicId(e.target.value)}
                    disabled={!isMicMuted || isMicTesting}
                    className="max-w-[220px] truncate rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                  >
                    {audioInputDevices.map((dev) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="flex items-center gap-2">
                <Label htmlFor="stt-mode-select" className="text-xs text-slate-400">
                  Speech Recognition:
                </Label>
                <select
                  id="stt-mode-select"
                  value={selectedSttMode}
                  onChange={(e) =>
                    onChangeSttMode(
                      e.target.value as "local_whisper" | "local_vosk" | "browser_web_speech"
                    )
                  }
                  disabled={!isMicMuted}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  <option value="local_whisper" disabled={!whisperAvailable}>
                    Local Offline Whisper (High Accuracy, Private)
                  </option>
                  <option value="local_vosk" disabled={!voskAvailable}>
                    Local Offline Vosk (Fast Streaming, Private)
                  </option>
                  <option value="browser_web_speech" disabled={!browserSpeechSupported}>
                    Browser SpeechRecognition {!browserSpeechSupported ? "(Unsupported)" : "(Cloud)"}
                  </option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Label htmlFor="silence-threshold-select" className="text-xs text-slate-400">
                  Auto-Submit Pause:
                </Label>
                <select
                  id="silence-threshold-select"
                  value={String(silenceThresholdMs)}
                  onChange={(e) => onChangeSilenceThresholdMs(Number(e.target.value))}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                >
                  <option value="1800">1.8s (Fast)</option>
                  <option value="2000">2.0s (Balanced)</option>
                  <option value="2500">2.5s (Thoughtful)</option>
                  <option value="3000">3.0s (Slow Pauses)</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={autoListenAfterQuestion}
                  onChange={(e) => onToggleAutoListen(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900"
                />
                <span>Auto-listen after AI finishes speaking</span>
              </label>
            </div>

            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                {isExternalStt
                  ? "Browser Speech API sends audio to browser speech service"
                  : "Audio processed locally; raw recordings are not saved"}
              </span>
              {isTabHidden ? (
                <span className="text-amber-300">Tab inactive — interview state preserved</span>
              ) : null}
            </div>
          </div>

          {/* Pre-interview live microphone test meter when testing outside active session */}
          {isMicTesting && session.status === "draft" ? (
            <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-slate-950/70 p-3">
              <div className="flex items-center justify-between text-[11px] text-emerald-300">
                <span>Live Microphone Test ({micLabel || "Default Mic"})</span>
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
        </CardContent>
      </Card>

      {micInputWarning ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{micInputWarning}</span>
        </div>
      ) : null}

      {voiceError ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span>{voiceError}</span>
        </div>
      ) : null}

      {/* Dual-Column Active Conversation Studio */}
      {(session.status === "active" || session.status === "paused") && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* AI Interviewer Column */}
          <Card
            className={`lg:col-span-6 transition-colors ${
              isAiSpeaking
                ? "border-sky-500/70 bg-slate-900/90 shadow-lg shadow-sky-950/30"
                : "border-slate-800/90 bg-slate-900/75"
            }`}
          >
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      isAiSpeaking
                        ? "border-sky-400/50 bg-sky-500/20 text-sky-300"
                        : "border-slate-700 bg-slate-800/80 text-slate-300"
                    }`}
                  >
                    <Bot className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <CardTitle className="text-base text-slate-50">
                      AI Interviewer &mdash; {PERSONA_LABELS[session.persona]}
                    </CardTitle>
                    <CardDescription className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex items-center gap-1 text-sky-300">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Natural English Speech
                      </span>
                      {activeVoiceName ? (
                        <span className="text-slate-400">
                          &bull; {activeVoiceName} ({activeTtsProvider || "tts"})
                        </span>
                      ) : null}
                    </CardDescription>
                  </div>
                </div>

                {/* Real Audio-Driven Waveform Bars (static flat baseline when silent) */}
                <div
                  aria-label={isAiSpeaking ? "AI speaking audio activity" : "AI audio idle"}
                  className="flex h-7 items-center gap-1 self-start rounded-md border border-slate-800 bg-slate-950/70 px-2.5"
                >
                  {WAVE_FACTORS.map((factor, idx) => {
                    const barHeightPct = isAiSpeaking
                      ? Math.max(18, Math.min(100, Math.round(effectiveAiEnergy * factor * 100)))
                      : 15;
                    return (
                      <span
                        key={idx}
                        className={`w-1 rounded-full transition-all duration-75 ${
                          isAiSpeaking ? "bg-sky-400" : "bg-slate-700"
                        }`}
                        style={{ height: `${barHeightPct}%` }}
                      />
                    );
                  })}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {voiceState === "ai_thinking" ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-sky-500/30 bg-slate-950/80 p-5 text-sm text-sky-200">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                  <span>Waiting for AI — analyzing your response and preparing next question...</span>
                </div>
              ) : (
                <div
                  aria-live="polite"
                  className="min-h-[150px] rounded-xl border border-slate-800/90 bg-slate-950/85 p-5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                      {isAiSpeaking ? "Live AI Transcript" : "Current Question"}
                    </h4>
                    {voiceState === "preparing_audio" ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-sky-300">
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        Preparing voice...
                      </span>
                    ) : isAiSpeaking ? (
                      <span className="text-[11px] font-medium text-emerald-300">
                        Speaking live
                      </span>
                    ) : !isMicMuted ? (
                      <span className="text-[11px] font-medium text-emerald-300">
                        {speechDetected ? "Speech detected" : "Listening to candidate"}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-base leading-relaxed text-slate-50 sm:text-[17px]">
                    {liveAiTranscript || session.current_question || "Waiting for question..."}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isBusy || !(liveAiTranscript || session.current_question)}
                    onClick={onRepeatQuestion}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Repeat Question
                  </Button>
                  {isAiSpeaking ? (
                    <Button type="button" variant="outline" size="sm" onClick={onStopAiAudio}>
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      Stop Audio
                    </Button>
                  ) : null}
                </div>
                <span className="text-[11px] text-slate-400">
                  {session.current_topic ? `Topic: ${session.current_topic}` : ""}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Candidate Response Column */}
          {!session.has_pending_answer ? (
            <Card
              className={`lg:col-span-6 transition-colors ${
                speechDetected
                  ? "border-emerald-400/80 bg-slate-900/95 shadow-lg shadow-emerald-950/30"
                  : !isMicMuted
                    ? "border-emerald-500/50 bg-slate-900/90"
                    : "border-slate-800/90 bg-slate-900/75"
              }`}
            >
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                        !isMicMuted
                          ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                          : "border-slate-700 bg-slate-800/80 text-slate-300"
                      }`}
                    >
                      {!isMicMuted ? (
                        <Mic className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <UserIcon className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <CardTitle className="text-base text-slate-50">
                        Your Spoken Response
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Active Mic: {micLabel || "Default Microphone"} &bull;{" "}
                        {voiceState === "processing_answer" || voiceState === "submitting_answer"
                          ? "Finalizing speech and submitting answer..."
                          : voiceState === "answer_submitted"
                            ? "Answer submitted to interviewer"
                            : !isMicMuted
                              ? speechDetected
                                ? silenceCountdownMs > 0
                                  ? `Auto-submitting in ${(silenceCountdownMs / 1000).toFixed(1)}s...`
                                  : `Speech detected (pauses up to ${(silenceThresholdMs / 1000).toFixed(1)}s allowed)`
                                : `Listening — speak naturally (silence ${silenceSeconds}s)`
                              : "Auto-listens when AI finishes, or click Start Speaking."}
                      </CardDescription>
                    </div>
                  </div>

                  <Badge
                    variant={
                      voiceState === "answer_submitted" || speechDetected || !isMicMuted
                        ? "success"
                        : voiceState === "recognition_error" || voiceState === "error"
                          ? "outline"
                          : "secondary"
                    }
                    className={`self-start ${
                      voiceState === "recognition_error" || voiceState === "error"
                        ? "border-red-500/50 text-red-200"
                        : ""
                    }`}
                  >
                    {VOICE_STATE_LABEL[voiceState]}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Real RMS Microphone Audio Level Meter */}
                <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      Input Audio Level ({micLabel || "Default Microphone"})
                    </span>
                    <span>
                      {isAudioActiveForMeter ? `${meterPct}%` : "Mic Paused"}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      data-testid="mic-audio-meter"
                      className={`h-full transition-all duration-75 ${
                        isAudioActiveForMeter && meterPct > 8 ? "bg-emerald-500" : "bg-slate-600"
                      }`}
                      style={{ width: `${isAudioActiveForMeter ? meterPct : 0}%` }}
                    />
                  </div>
                </div>

                {cameraEnabled && cameraStream ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
                    <p className="mb-1.5 text-[11px] text-slate-400">
                      Local Camera Self-View (stays strictly in your browser; never recorded or
                      analyzed)
                    </p>
                    <video
                      ref={videoRef}
                      autoPlay
                      muted
                      playsInline
                      className="max-h-40 w-full rounded border border-slate-800 object-cover"
                    />
                  </div>
                ) : null}

                {/* Voice Processing & Submitted Status Cards */}
                {voiceState === "processing_answer" || voiceState === "submitting_answer" ? (
                  <div className="flex items-center gap-2.5 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-200">
                    <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                    <span>
                      Processing final speech transcript and sending automatically to interviewer...
                    </span>
                  </div>
                ) : voiceState === "answer_submitted" ? (
                  <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span>Answer submitted automatically. Waiting for AI response...</span>
                  </div>
                ) : null}

                {/* Live Candidate Transcript */}
                <div
                  aria-live="polite"
                  className="min-h-[120px] rounded-xl border border-emerald-500/25 bg-slate-950/80 p-4 text-sm"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    <span>Live Candidate Transcript</span>
                    {candidateInterimText ? (
                      <Badge variant="outline" className="text-[10px]">
                        Partial
                      </Badge>
                    ) : candidateFinalText ? (
                      <Badge variant="success" className="text-[10px]">
                        Final
                      </Badge>
                    ) : (
                      <span className="font-normal normal-case text-slate-400">
                        {!isMicMuted
                          ? "Speak naturally — auto-submits when finished"
                          : "Waiting to listen"}
                      </span>
                    )}
                  </div>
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
                    <p className="text-slate-500">
                      {session.status === "paused"
                        ? "Interview is paused. Click Resume above to continue."
                        : "Your recognized speech will appear progressively here."}
                    </p>
                  )}
                </div>

                {/* Error Recovery Controls ONLY when microphone unavailable or STT error occurs */}
                {isRecognitionOrMicError ? (
                  <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5">
                    <Label htmlFor="candidate-recovery-input" className="text-xs text-amber-200">
                      Speech Recognition Recovery Input (type or edit response only due to error/mic
                      unavailability)
                    </Label>
                    <Textarea
                      id="candidate-recovery-input"
                      aria-label="Recovery interview answer"
                      rows={3}
                      disabled={!isActiveSession || isBusy}
                      value={candidateFinalText}
                      onChange={(e) => onChangeCandidateFinalText(e.target.value)}
                      placeholder="Enter or edit your answer to recover from microphone/recognition issue..."
                    />
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        disabled={!isActiveSession || isBusy || candidateFinalText.trim().length < 2}
                        onClick={() => onSubmitRecoveryAnswer(candidateFinalText)}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Submit Recovery Answer
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    variant={isMicMuted ? "default" : "destructive"}
                    size="sm"
                    disabled={!isActiveSession || isBusy}
                    onClick={onToggleMic}
                  >
                    {isMicMuted ? (
                      <>
                        <Mic className="h-4 w-4" aria-hidden="true" />
                        Start Speaking
                      </>
                    ) : (
                      <>
                        <MicOff className="h-4 w-4" aria-hidden="true" />
                        Mute Mic
                      </>
                    )}
                  </Button>
                  <span className="text-[11px] text-slate-400">
                    Answers finalize &amp; submit automatically after {(silenceThresholdMs / 1000).toFixed(1)}s silence
                  </span>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      {/* Collapsible Synchronized Voice Transcript Log */}
      {transcriptHistory.length > 0 ? (
        <details className="rounded-xl border border-slate-800/90 bg-slate-900/55 p-4">
          <summary className="cursor-pointer text-xs font-medium text-slate-300">
            Synchronized Voice Transcript Segments ({transcriptHistory.length})
          </summary>
          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
            {transcriptHistory.map((seg) => (
              <div
                key={seg.id}
                className="flex flex-col gap-0.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span
                    className={`font-semibold uppercase ${
                      seg.speaker === "ai" ? "text-sky-300" : "text-emerald-300"
                    }`}
                  >
                    {seg.speaker === "ai" ? PERSONA_LABELS[session.persona] : "Candidate"} &bull;{" "}
                    {seg.segment_type}
                  </span>
                  <span>#{seg.sequence_number}</span>
                </div>
                <p className="text-slate-200">{seg.text}</p>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
