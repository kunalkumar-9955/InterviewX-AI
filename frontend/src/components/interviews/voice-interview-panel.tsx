"use client";

import React, { useEffect, useRef } from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Send,
  Square,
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
import type { DevicePermissionState, TranscriptSegmentItem, VoiceState } from "@/types/voice";

interface VoiceInterviewPanelProps {
  session: InterviewSessionDetail;
  voiceState: VoiceState;
  wsConnected: boolean;
  reconnectAttempt: number;
  micPermission: DevicePermissionState;
  micLabel: string | null;
  speakerReady: boolean;
  browserSpeechSupported: boolean;
  selectedSttMode: "local_vosk" | "browser_web_speech";
  onChangeSttMode: (mode: "local_vosk" | "browser_web_speech") => void;
  autoListenAfterQuestion: boolean;
  onToggleAutoListen: (enabled: boolean) => void;
  isMicMuted: boolean;
  audioLevel: number;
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
  onFinishAnswer: (explicitText?: string) => void;
  onToggleCamera: () => void;
}

const VOICE_STATE_LABEL: Record<VoiceState, string> = {
  idle: "Idle",
  checking_permissions: "Checking Audio Devices",
  connecting: "Connecting...",
  ready: "Ready",
  ai_thinking: "Interviewer Thinking",
  ai_speaking: "Interviewer Speaking",
  candidate_listening: "Listening to Candidate",
  candidate_reviewing: "Reviewing Transcript",
  submitting_answer: "Submitting Answer",
  reconnecting: "Reconnecting...",
  paused: "Voice Paused",
  completed: "Completed",
  error: "Connection Issue",
};

export function VoiceInterviewPanel({
  session,
  voiceState,
  wsConnected,
  reconnectAttempt,
  micPermission,
  micLabel,
  speakerReady,
  browserSpeechSupported,
  selectedSttMode,
  onChangeSttMode,
  autoListenAfterQuestion,
  onToggleAutoListen,
  isMicMuted,
  audioLevel,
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
  onFinishAnswer,
  onToggleCamera,
}: VoiceInterviewPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = cameraStream;
    }
  }, [cameraStream]);

  const isBusy = voiceState === "ai_thinking" || voiceState === "submitting_answer";
  const isActiveSession = session.status === "active";
  const canFinish =
    isActiveSession &&
    !isBusy &&
    (candidateFinalText.trim().length >= 2 || candidateInterimText.trim().length >= 2);
  const meterPct = Math.min(100, Math.max(0, Math.round(audioLevel * 100)));

  return (
    <div className="space-y-4">
      {/* Connection & Audio Diagnostics Bar */}
      <Card className="bg-slate-900/60">
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={wsConnected ? "success" : "outline"}
                className={`gap-1 ${!wsConnected ? "border-amber-500/40 text-amber-200" : ""}`}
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
                className={`gap-1 ${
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
                className={`gap-1 ${!speakerReady ? "border-amber-500/40 text-amber-200" : ""}`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Speaker: {speakerReady ? "Ready" : "Unavailable"}
              </Badge>

              <Badge variant="outline" className="gap-1">
                <Radio className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                {VOICE_STATE_LABEL[voiceState]}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onCheckDevices}>
                Check Mic & Speakers
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onToggleCamera}
                aria-label={cameraEnabled ? "Disable local camera preview" : "Enable local camera preview"}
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

          <div className="flex flex-wrap items-center gap-4 border-t border-slate-800/80 pt-3 text-xs text-slate-300">
            <div className="flex items-center gap-2">
              <Label htmlFor="stt-mode-select" className="text-xs text-slate-400">
                Speech Recognition:
              </Label>
              <select
                id="stt-mode-select"
                value={selectedSttMode}
                onChange={(e) =>
                  onChangeSttMode(e.target.value as "local_vosk" | "browser_web_speech")
                }
                disabled={!isMicMuted}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
              >
                <option value="local_vosk">Local Offline Vosk (Private)</option>
                <option value="browser_web_speech" disabled={!browserSpeechSupported}>
                  Browser SpeechRecognition {!browserSpeechSupported ? "(Unsupported)" : ""}
                </option>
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

            {isTabHidden ? (
              <span className="text-amber-300">Tab inactive — interview state preserved</span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {voiceError ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{voiceError}</span>
        </div>
      ) : null}

      {/* AI Interviewer Live Voice & Progressive Transcript */}
      {(session.status === "active" || session.status === "paused") && (
        <Card className="border-sky-500/30 bg-slate-900/70">
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Volume2
                    className={`h-4 w-4 ${isAiSpeaking ? "text-emerald-400" : "text-sky-400"}`}
                    aria-hidden="true"
                  />
                  AI Interviewer &mdash; {PERSONA_LABELS[session.persona]}
                </CardTitle>
                <CardDescription className="text-xs">
                  {activeVoiceName
                    ? `Voice: ${activeVoiceName} (${activeTtsProvider || "tts"})`
                    : "Natural English Speech"}
                  {isAiSpeaking ? " • Speaking live..." : ""}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {isAiSpeaking ? (
                  <Button type="button" variant="outline" size="sm" onClick={onStopAiAudio}>
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Stop Audio
                  </Button>
                ) : null}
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
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {voiceState === "ai_thinking" ? (
              <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-slate-950/70 p-4 text-sm text-sky-200">
                <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                <span>AI interviewer is thinking and preparing the next voice response...</span>
              </div>
            ) : (
              <div
                aria-live="polite"
                className="rounded-lg border border-slate-800 bg-slate-950/80 p-4"
              >
                <h4 className="mb-1 text-[11px] font-medium uppercase tracking-wider text-sky-400">
                  {isAiSpeaking ? "Live AI Transcript" : "Current Question"}
                </h4>
                <p className="text-base leading-relaxed text-slate-100">
                  {liveAiTranscript || session.current_question || "Waiting for question..."}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Candidate Live Microphone, Real RMS Audio Meter & Final Review */}
      {(session.status === "active" || session.status === "paused") && !session.has_pending_answer && (
        <Card className="border-slate-800 bg-slate-900/70">
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  {!isMicMuted ? (
                    <Mic className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <MicOff className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  )}
                  Your Spoken Response
                </CardTitle>
                <CardDescription className="text-xs">
                  {!isMicMuted
                    ? `Listening live${silenceSeconds >= 2 ? ` • Silence detected (${silenceSeconds}s)` : ""}`
                    : "Unmute microphone to speak your answer, or review/edit text below."}
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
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

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!canFinish}
                  onClick={() => onFinishAnswer()}
                >
                  {voiceState === "submitting_answer" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      Finish Answer
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={
                    !isActiveSession ||
                    isBusy ||
                    candidateFinalText.trim().length < 2
                  }
                  onClick={() => onFinishAnswer(candidateFinalText)}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Submit Answer
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Real RMS Microphone Activity Meter */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Microphone Audio Level</span>
                <span>{!isMicMuted ? `${meterPct}%` : "Muted"}</span>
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

            {cameraEnabled && cameraStream ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-2">
                <p className="mb-1.5 text-[11px] text-slate-400">
                  Local Camera Self-View (stays strictly in your browser; never recorded or analyzed)
                </p>
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="max-h-44 rounded border border-slate-800 object-cover"
                />
              </div>
            ) : null}

            {/* Live Partial + Final Candidate Speech Transcript */}
            {(candidateFinalText || candidateInterimText) && (
              <div
                aria-live="polite"
                className="rounded-lg border border-emerald-500/20 bg-slate-950/70 p-3 text-sm"
              >
                <div className="mb-1 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-emerald-400">
                  <span>Live Candidate Transcript</span>
                  {candidateInterimText ? (
                    <Badge variant="outline" className="text-[10px]">
                      Partial
                    </Badge>
                  ) : (
                    <Badge variant="success" className="text-[10px]">
                      Final
                    </Badge>
                  )}
                </div>
                <p className="text-slate-100">
                  {candidateFinalText}
                  {candidateInterimText ? (
                    <span className="italic text-slate-400">
                      {candidateFinalText ? " " : ""}
                      {candidateInterimText}
                    </span>
                  ) : null}
                </p>
              </div>
            )}

            {/* Editable Final Review / Fallback Input */}
            <div className="space-y-1.5">
              <Label htmlFor="candidate-review-input" className="text-xs text-slate-400">
                Review Final Transcript (or type answer directly)
              </Label>
              <Textarea
                id="candidate-review-input"
                aria-label="Your interview answer"
                rows={4}
                disabled={!isActiveSession || isBusy}
                value={candidateFinalText}
                onChange={(e) => onChangeCandidateFinalText(e.target.value)}
                placeholder={
                  session.status === "paused"
                    ? "Interview is paused. Click Resume above to continue."
                    : "Speak into your microphone or type your response here, then click Finish Answer."
                }
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Synchronized Voice Transcript Timeline */}
      {transcriptHistory.length > 0 ? (
        <details className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-4">
          <summary className="cursor-pointer text-xs font-medium text-slate-300">
            Synchronized Voice Transcript Segments ({transcriptHistory.length})
          </summary>
          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
            {transcriptHistory.map((seg) => (
              <div
                key={seg.id}
                className="flex flex-col gap-0.5 rounded border border-slate-800/80 bg-slate-950/60 p-2.5"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-semibold uppercase text-sky-300">
                    {seg.speaker === "ai" ? PERSONA_LABELS[session.persona] : "Candidate"} •{" "}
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
