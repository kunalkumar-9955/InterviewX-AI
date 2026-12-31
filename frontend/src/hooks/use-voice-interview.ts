"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { extractApiError, refreshAccessToken } from "@/lib/api-client";
import {
  exitInterviewFullscreen,
  getSharedAudioContext,
  isDocumentFullscreen,
  mergeTranscriptWithoutOverlap,
  requestInterviewFullscreen,
  resampleMonoFloat32ToInt16,
  unlockSharedAudioOutput,
} from "@/lib/interview-media";
import { getAccessToken } from "@/lib/token-store";
import { interviewService } from "@/services/interview.service";
import { resolveVoiceWebSocketUrl, voiceService } from "@/services/voice.service";
import type { InterviewSessionDetail } from "@/types/interview";
import type {
  AudioInputDeviceInfo,
  DevicePermissionState,
  STTProviderName,
  TranscriptSegmentItem,
  TTSWordBoundary,
  VoiceHealthStatus,
  VoiceState,
} from "@/types/voice";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getBrowserSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function base64ChunksToBlob(chunks: string[], mimeType: string): Blob {
  const byteArrays = chunks.map((b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  });
  return new Blob(byteArrays, { type: mimeType });
}

function makeEventId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

interface UseVoiceInterviewOptions {
  sessionId: string | undefined;
  session: InterviewSessionDetail | null;
  onSessionUpdate: (session: InterviewSessionDetail) => void;
  onErrorMessage: (message: string | null) => void;
}

interface PendingAiAudioBuffer {
  turnId: string | null;
  mimeType: string;
  provider: string;
  voice: string;
  fullText: string;
  boundaries: TTSWordBoundary[];
  chunks: string[];
}

const MIN_SPEECH_DURATION_MS = 450;
const BASE_SPEECH_RMS_THRESHOLD = 0.032;
const STT_FINALIZE_TIMEOUT_MS = 15000;

export function useVoiceInterview({
  sessionId,
  session,
  onSessionUpdate,
  onErrorMessage,
}: UseVoiceInterviewOptions) {
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [wsConnected, setWsConnected] = useState(false);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const [micPermission, setMicPermission] = useState<DevicePermissionState>("unknown");
  const [micLabel, setMicLabel] = useState<string | null>(null);
  const [audioInputDevices, setAudioInputDevices] = useState<AudioInputDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const [isMicTesting, setIsMicTesting] = useState(false);
  const [micInputWarning, setMicInputWarning] = useState<string | null>(null);
  const [speakerReady, setSpeakerReady] = useState<boolean>(true);
  const [browserSpeechSupported, setBrowserSpeechSupported] = useState<boolean>(false);

  const [voiceHealth, setVoiceHealth] = useState<VoiceHealthStatus | null>(null);
  const [selectedSttMode, setSelectedSttMode] = useState<
    "local_whisper" | "local_vosk" | "browser_web_speech"
  >("local_whisper");
  const [autoListenAfterQuestion, setAutoListenAfterQuestion] = useState(true);
  const [silenceThresholdMs, setSilenceThresholdMs] = useState<number>(2000);
  const [silenceCountdownMs, setSilenceCountdownMs] = useState<number>(0);

  const [isMicMuted, setIsMicMuted] = useState(true);
  const [speechDetected, setSpeechDetected] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [aiAudioLevel, setAiAudioLevel] = useState(0);
  const [silenceSeconds, setSilenceSeconds] = useState(0);
  const [isTabHidden, setIsTabHidden] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [fullscreenExitedAt, setFullscreenExitedAt] = useState<string | null>(null);

  const [liveAiTranscript, setLiveAiTranscript] = useState("");
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [activeTtsProvider, setActiveTtsProvider] = useState<string | null>(null);
  const [activeVoiceName, setActiveVoiceName] = useState<string | null>(null);

  const [candidateFinalText, setCandidateFinalText] = useState("");
  const [candidateInterimText, setCandidateInterimText] = useState("");
  const [transcriptHistory, setTranscriptHistory] = useState<TranscriptSegmentItem[]>([]);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [activeMicStream, setActiveMicStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const shouldReconnectRef = useRef(true);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSeqRef = useRef<number>(0);
  const activeTurnIdRef = useRef<string | null>(null);
  const captureTurnIdRef = useRef<string | null>(null);
  const pendingSubmissionIdRef = useRef<string>(makeEventId("sub"));
  const voiceStateRef = useRef<VoiceState>("idle");
  const isListeningRef = useRef(false);
  const autoListenRef = useRef(true);
  const selectedSttRef = useRef<STTProviderName>("local_whisper");
  const selectedMicIdRef = useRef<string>("");
  const silenceThresholdMsRef = useRef<number>(2000);
  const spokenTurnIdsRef = useRef<Set<string>>(new Set());

  const audioBufferRef = useRef<PendingAiAudioBuffer | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const aiAnalyserRef = useRef<AnalyserNode | null>(null);
  const aiAnimFrameRef = useRef<number | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const isPlayingAudioRef = useRef(false);
  const cachedQuestionAudioRef = useRef<{
    text: string;
    blob: Blob;
    boundaries: TTSWordBoundary[];
    fullText: string;
  } | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Mic Test refs (pre-interview / between turns)
  const micTestStreamRef = useRef<MediaStream | null>(null);
  const micTestCtxRef = useRef<AudioContext | null>(null);
  const micTestFrameRef = useRef<number | null>(null);
  const isMicTestingRef = useRef(false);

  // VAD & Auto-Submit refs
  const noiseFloorRef = useRef<number>(0.014);
  const speechAccumulatedMsRef = useRef<number>(0);
  const hasDetectedSpeechRef = useRef<boolean>(false);
  const lastFrameTimeRef = useRef<number>(0);
  const lastSpeechActivityAtRef = useRef<number | null>(null);
  const awaitingFinalSttRef = useRef<boolean>(false);
  const partialFrozenRef = useRef<boolean>(false);
  const sttFinalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSubmittingTurnRef = useRef<boolean>(false);

  const sessionStatusRef = useRef<string | undefined>(session?.status);
  sessionStatusRef.current = session?.status;
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const syncedQuestionKeyRef = useRef<string>("");
  const liveAiTranscriptRef = useRef<string>("");
  const candidateFinalTextRef = useRef<string>("");
  const candidateInterimTextRef = useRef<string>("");
  const micPermissionRef = useRef<DevicePermissionState>("unknown");
  const micLabelRef = useRef<string | null>(null);
  const wasFullscreenRef = useRef<boolean>(false);
  const isFullscreenRef = useRef<boolean>(false);

  const playBlobRef = useRef<
    (blob: Blob, fullText: string, boundaries: TTSWordBoundary[], allowAutoListen: boolean) => void
  >(() => {});
  const speakFallbackRef = useRef<(fullText: string, allowAutoListen: boolean) => void>(() => {});
  const finishAnswerRef = useRef<(explicitText?: string) => Promise<boolean>>(async () => false);
  const startMicCaptureRef = useRef<() => Promise<void>>(async () => {});
  const onSessionUpdateRef = useRef(onSessionUpdate);
  const onErrorMessageRef = useRef(onErrorMessage);

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    autoListenRef.current = autoListenAfterQuestion;
  }, [autoListenAfterQuestion]);

  useEffect(() => {
    selectedSttRef.current = selectedSttMode;
  }, [selectedSttMode]);

  useEffect(() => {
    selectedMicIdRef.current = selectedMicId;
  }, [selectedMicId]);

  useEffect(() => {
    silenceThresholdMsRef.current = silenceThresholdMs;
  }, [silenceThresholdMs]);

  useEffect(() => {
    liveAiTranscriptRef.current = liveAiTranscript;
  }, [liveAiTranscript]);

  useEffect(() => {
    candidateFinalTextRef.current = candidateFinalText;
  }, [candidateFinalText]);

  useEffect(() => {
    candidateInterimTextRef.current = candidateInterimText;
  }, [candidateInterimText]);

  useEffect(() => {
    micPermissionRef.current = micPermission;
  }, [micPermission]);

  useEffect(() => {
    micLabelRef.current = micLabel;
  }, [micLabel]);

  useEffect(() => {
    onSessionUpdateRef.current = onSessionUpdate;
    onErrorMessageRef.current = onErrorMessage;
  }, [onErrorMessage, onSessionUpdate]);

  const stopMicTest = useCallback(() => {
    isMicTestingRef.current = false;
    setIsMicTesting(false);
    if (micTestFrameRef.current !== null) {
      cancelAnimationFrame(micTestFrameRef.current);
      micTestFrameRef.current = null;
    }
    if (micTestCtxRef.current) {
      void micTestCtxRef.current.close().catch(() => {});
      micTestCtxRef.current = null;
    }
    if (micTestStreamRef.current) {
      micTestStreamRef.current.getTracks().forEach((t) => t.stop());
      micTestStreamRef.current = null;
    }
    if (!isListeningRef.current) {
      setAudioLevel(0);
    }
  }, []);

  const refreshAudioDevices = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs: AudioInputDeviceInfo[] = devices
        .filter((d) => d.kind === "audioinput")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setAudioInputDevices(inputs);
      if (inputs.length > 0 && !inputs.some((d) => d.deviceId === selectedMicIdRef.current)) {
        const preferred = inputs.find((d) => d.deviceId !== "communications") || inputs[0];
        setSelectedMicId(preferred.deviceId);
        if (
          !micLabelRef.current &&
          preferred.label &&
          !preferred.label.startsWith("Microphone ")
        ) {
          micLabelRef.current = preferred.label;
          setMicLabel(preferred.label);
        }
      }
      const hasAudioOut = devices.some((d) => d.kind === "audiooutput");
      setSpeakerReady(hasAudioOut || typeof Audio !== "undefined");
    } catch {
      // ignore enumeration failures on restricted browsers
    }
  }, []);

  useEffect(() => {
    setBrowserSpeechSupported(Boolean(getBrowserSpeechRecognitionCtor()));
    setSpeakerReady(typeof window !== "undefined" && typeof Audio !== "undefined");

    const initialFs = isDocumentFullscreen();
    setIsFullscreen(initialFs);
    isFullscreenRef.current = initialFs;
    wasFullscreenRef.current = wasFullscreenRef.current || initialFs;

    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: "microphone" as PermissionName })
        .then((status) => {
          if (status.state === "granted") {
            setMicPermission((prev) => (prev === "unknown" ? "granted" : prev));
          } else if (status.state === "denied") {
            setMicPermission("denied");
          }
        })
        .catch(() => {});
    }

    void refreshAudioDevices();
    const mediaDevices = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    const onDeviceChange = () => {
      void refreshAudioDevices();
    };
    mediaDevices?.addEventListener?.("devicechange", onDeviceChange);

    const onVisChange = () => setIsTabHidden(document.hidden);
    const onFullscreenChange = () => {
      const fsNow = isDocumentFullscreen();
      const wasFs = wasFullscreenRef.current || isFullscreenRef.current;
      wasFullscreenRef.current = fsNow;
      isFullscreenRef.current = fsNow;
      setIsFullscreen(fsNow);

      if (fsNow) {
        setFullscreenExitedAt(null);
        setFullscreenError(null);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "fullscreen.entered",
              turn_id: activeTurnIdRef.current,
              client_timestamp: new Date().toISOString(),
            })
          );
        }
      } else if (wasFs && sessionStatusRef.current === "active") {
        const exitedAt = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        setFullscreenExitedAt(exitedAt);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "fullscreen.exited",
              turn_id: activeTurnIdRef.current,
              client_timestamp: new Date().toISOString(),
              reason: "exited_during_active_interview",
            })
          );
        }
      }
    };

    document.addEventListener("visibilitychange", onVisChange);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
      document.removeEventListener("visibilitychange", onVisChange);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [refreshAudioDevices]);

  const enterFullscreen = useCallback(async () => {
    const res = await requestInterviewFullscreen();
    if (!res.ok) {
      setFullscreenError(
        res.error || "Browser blocked fullscreen mode. Click Re-enter Fullscreen to enable it."
      );
      return false;
    }
    setFullscreenError(null);
    setFullscreenExitedAt(null);
    wasFullscreenRef.current = true;
    isFullscreenRef.current = true;
    setIsFullscreen(true);
    return true;
  }, []);

  const exitFullscreen = useCallback(async () => {
    await exitInterviewFullscreen();
  }, []);

  const stopAiAudio = useCallback((notifyServer = false) => {
    if (autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    isPlayingAudioRef.current = false;
    if (aiAnimFrameRef.current !== null) {
      cancelAnimationFrame(aiAnimFrameRef.current);
      aiAnimFrameRef.current = null;
    }
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.onended = null;
        audioSourceRef.current.stop();
        audioSourceRef.current.disconnect();
      } catch {
        // ignore stop errors if already ended
      }
      audioSourceRef.current = null;
    }
    if (aiAnalyserRef.current) {
      try {
        aiAnalyserRef.current.disconnect();
      } catch {
        // ignore
      }
      aiAnalyserRef.current = null;
    }
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current.onended = null;
      audioElementRef.current.ontimeupdate = null;
      audioElementRef.current.onerror = null;
      audioElementRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setAiAudioLevel(0);
    setIsAiSpeaking(false);
    if (notifyServer && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "tts.stop" }));
    }
    if (voiceStateRef.current === "ai_speaking" && sessionStatusRef.current === "active") {
      setVoiceState("ready");
    }
  }, []);

  const stopMicCapture = useCallback(
    (opts?: { finalizeRequested?: boolean; turnId?: string | null }) => {
      const finalizeRequested = Boolean(opts?.finalizeRequested);
      const effectiveTurn = opts?.turnId ?? captureTurnIdRef.current ?? activeTurnIdRef.current;

      isListeningRef.current = false;
      setIsMicMuted(true);
      setSpeechDetected(false);
      setAudioLevel(0);
      setSilenceSeconds(0);
      setSilenceCountdownMs(0);
      lastSpeechActivityAtRef.current = null;

      if (meterFrameRef.current !== null) {
        cancelAnimationFrame(meterFrameRef.current);
        meterFrameRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
        recognitionRef.current = null;
      }
      if (processorRef.current) {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
        processorRef.current = null;
      }
      if (analyserRef.current) {
        analyserRef.current.disconnect();
        analyserRef.current = null;
      }
      if (silentGainRef.current) {
        silentGainRef.current.disconnect();
        silentGainRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        setActiveMicStream(null);
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "candidate.audio.stopped",
            turn_id: effectiveTurn,
            finalize_requested: finalizeRequested,
          })
        );
      }
    },
    []
  );

  // Sync session lifecycle & clean exit fullscreen/websocket on completion or cancellation
  useEffect(() => {
    sessionStatusRef.current = session?.status;
    if (session?.status === "completed" || session?.status === "cancelled") {
      shouldReconnectRef.current = false;
      stopMicTest();
      stopMicCapture();
      stopAiAudio(false);
      setFullscreenExitedAt(null);
      setFullscreenError(null);
      void exitInterviewFullscreen();
      if (wsRef.current && session.status === "cancelled") {
        wsRef.current.close();
        wsRef.current = null;
      }
    }
    if (session?.turns) {
      const pending = session.turns.find((t) => !t.spoken_response) ?? null;
      activeTurnIdRef.current = pending?.id ?? null;
      const nextQuestion = pending?.question_text || session.current_question || "";
      const nextKey = `${pending?.id ?? "none"}:${nextQuestion}`;
      if (nextQuestion && nextKey !== syncedQuestionKeyRef.current && !isPlayingAudioRef.current) {
        syncedQuestionKeyRef.current = nextKey;
        setLiveAiTranscript(nextQuestion);
      }
    }
  }, [session, stopAiAudio, stopMicCapture, stopMicTest]);

  const triggerAutoEndOfSpeech = useCallback(() => {
    if (!isListeningRef.current || awaitingFinalSttRef.current || isSubmittingTurnRef.current) {
      return;
    }
    const turnId = captureTurnIdRef.current ?? activeTurnIdRef.current;
    awaitingFinalSttRef.current = true;
    partialFrozenRef.current = true;
    setVoiceState("processing_answer");
    setSilenceCountdownMs(0);

    const mode = selectedSttRef.current;
    stopMicCapture({ finalizeRequested: true, turnId });

    if (sttFinalizeTimerRef.current) {
      clearTimeout(sttFinalizeTimerRef.current);
      sttFinalizeTimerRef.current = null;
    }

    if (mode === "browser_web_speech") {
      // Allow browser SpeechRecognition final phrase to settle cleanly
      sttFinalizeTimerRef.current = setTimeout(() => {
        awaitingFinalSttRef.current = false;
        const assembled = `${candidateFinalTextRef.current} ${candidateInterimTextRef.current}`.trim();
        if (assembled.length >= 2) {
          void finishAnswerRef.current(assembled);
        } else {
          setVoiceError(
            "No speech was captured clearly. Keep speaking or retry below."
          );
          setVoiceState("recognition_error");
        }
      }, 400);
      return;
    }

    // Safety guard if Whisper/Vosk server finalization stalls or disconnects
    sttFinalizeTimerRef.current = setTimeout(() => {
      if (!awaitingFinalSttRef.current) return;
      awaitingFinalSttRef.current = false;
      const fallbackText =
        `${candidateFinalTextRef.current} ${candidateInterimTextRef.current}`.trim();
      if (fallbackText.length >= 2) {
        void finishAnswerRef.current(fallbackText);
      } else {
        setVoiceError(
          "Speech finalization timed out. Check your microphone connection or type your recovery response below."
        );
        setVoiceState("recognition_error");
      }
    }, STT_FINALIZE_TIMEOUT_MS);
  }, [stopMicCapture]);

  const startMicCapture = useCallback(async () => {
    if (isListeningRef.current || awaitingFinalSttRef.current || isSubmittingTurnRef.current) return;
    if (sessionStatusRef.current !== "active") return;

    stopMicTest();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission("unsupported");
      setVoiceState("recognition_error");
      setVoiceError(
        "This browser does not support microphone capture. You can enter a recovery response below."
      );
      return;
    }

    unlockSharedAudioOutput();
    stopAiAudio(false);
    setVoiceError(null);
    setMicInputWarning(null);
    partialFrozenRef.current = false;
    captureTurnIdRef.current = activeTurnIdRef.current;

    const buildConstraints = (deviceId: string): MediaStreamConstraints => ({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(buildConstraints(selectedMicIdRef.current));
      } catch (firstErr) {
        const errName = (firstErr as { name?: string }).name;
        if (errName === "OverconstrainedError" && selectedMicIdRef.current) {
          stream = await navigator.mediaDevices.getUserMedia(buildConstraints(""));
          setMicInputWarning("Previously selected microphone unavailable; switched to default device.");
        } else {
          throw firstErr;
        }
      }

      micStreamRef.current = stream;
      setActiveMicStream(stream);
      const track = stream.getAudioTracks()[0];
      const detectedLabel = track?.label || "Microphone ready";
      setMicLabel(detectedLabel);
      setMicPermission("granted");
      void refreshAudioDevices();

      if (track) {
        track.onended = () => {
          if (isListeningRef.current) {
            stopMicCapture();
            setMicInputWarning("Microphone was disconnected during the interview.");
            setVoiceError(
              "Your microphone disconnected. Reconnect your device and click Start Speaking or enter recovery text."
            );
            setVoiceState("recognition_error");
          }
        };
        track.onmute = () => {
          setMicInputWarning("Microphone appears muted by the operating system or hardware.");
        };
        track.onunmute = () => {
          setMicInputWarning(null);
        };
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      let ctx: AudioContext;
      try {
        ctx = new AudioCtx({ sampleRate: 16000 });
      } catch {
        ctx = new AudioCtx();
      }
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      analyserRef.current = analyser;

      // Initialize VAD state freshly for this listening window
      noiseFloorRef.current = 0.014;
      speechAccumulatedMsRef.current = 0;
      hasDetectedSpeechRef.current = false;
      lastFrameTimeRef.current = Date.now();
      lastSpeechActivityAtRef.current = null;
      let sustainedClipFrames = 0;

      const timeData = new Float32Array(analyser.fftSize);
      const updateMeter = () => {
        if (!isListeningRef.current || !analyserRef.current) return;
        const now = Date.now();
        const dtMs = Math.min(200, Math.max(8, now - lastFrameTimeRef.current));
        lastFrameTimeRef.current = now;

        analyserRef.current.getFloatTimeDomainData(timeData);
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          const abs = Math.abs(timeData[i]);
          if (abs > peak) peak = abs;
          sumSq += timeData[i] * timeData[i];
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const normalizedLevel = Math.min(1, rms * 4.0);
        setAudioLevel(Number(normalizedLevel.toFixed(3)));

        if (peak >= 0.995) {
          sustainedClipFrames += 1;
          if (sustainedClipFrames === 8) {
            setMicInputWarning("Input signal is clipping—step slightly back from your microphone.");
          }
        } else {
          sustainedClipFrames = 0;
        }

        const speechThreshold = Math.max(BASE_SPEECH_RMS_THRESHOLD, noiseFloorRef.current * 2.4);
        const hasNewWords =
          candidateFinalTextRef.current.trim().length > 0 ||
          candidateInterimTextRef.current.trim().length > 0;

        if (rms > speechThreshold) {
          speechAccumulatedMsRef.current += dtMs;
          lastSpeechActivityAtRef.current = now;
          setSilenceSeconds(0);
          setSilenceCountdownMs(0);
          if (speechAccumulatedMsRef.current >= MIN_SPEECH_DURATION_MS || hasNewWords) {
            hasDetectedSpeechRef.current = true;
            setSpeechDetected(true);
            if (voiceStateRef.current !== "speech_detected") {
              setVoiceState("speech_detected");
            }
          }
        } else {
          // Adapt ambient noise floor gently only when below speech threshold
          noiseFloorRef.current = Math.min(
            0.032,
            Math.max(0.004, noiseFloorRef.current * 0.93 + rms * 0.07)
          );
          if (hasNewWords && !hasDetectedSpeechRef.current) {
            hasDetectedSpeechRef.current = true;
            lastSpeechActivityAtRef.current = now;
          }

          if (hasDetectedSpeechRef.current && lastSpeechActivityAtRef.current !== null) {
            const silentMs = now - lastSpeechActivityAtRef.current;
            setSilenceSeconds(Math.floor(silentMs / 1000));
            const thresholdMs = silenceThresholdMsRef.current;
            if (silentMs >= 700 && silentMs < thresholdMs) {
              setSilenceCountdownMs(thresholdMs - silentMs);
            } else if (silentMs < 700) {
              setSilenceCountdownMs(0);
            }

            if (silentMs >= thresholdMs) {
              triggerAutoEndOfSpeech();
              return;
            }
          }
        }

        meterFrameRef.current = requestAnimationFrame(updateMeter);
      };

      const sttMode = selectedSttRef.current;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "candidate.audio.started",
            turn_id: captureTurnIdRef.current,
            stt_provider: sttMode,
            sample_rate: 16000,
          })
        );
      }

      if (sttMode === "browser_web_speech") {
        const SpeechCtor = getBrowserSpeechRecognitionCtor();
        if (!SpeechCtor) {
          setVoiceError(
            "Browser Web Speech API unavailable. Switching to Local Whisper offline recognition."
          );
          setSelectedSttMode("local_whisper");
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close().catch(() => {});
          return;
        }
        const recognition = new SpeechCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = "en-US";
        recognition.onresult = (event: SpeechRecognitionEventLike) => {
          let interim = "";
          let addedFinal = "";
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const res = event.results[i];
            const transcript = res[0]?.transcript || "";
            if (res.isFinal) {
              addedFinal += ` ${transcript}`;
            } else {
              interim += ` ${transcript}`;
            }
          }
          const cleanInterim = interim.trim();
          const cleanFinal = addedFinal.trim();
          if (cleanInterim || cleanFinal) {
            lastSpeechActivityAtRef.current = Date.now();
            hasDetectedSpeechRef.current = true;
            setSpeechDetected(true);
            setSilenceCountdownMs(0);
            if (voiceStateRef.current !== "speech_detected") {
              setVoiceState("speech_detected");
            }
          }
          if (cleanFinal) {
            const merged = mergeTranscriptWithoutOverlap(candidateFinalTextRef.current, cleanFinal);
            const nextCommitted = merged.combined;
            setCandidateInterimText("");
            setCandidateFinalText(nextCommitted);
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  type: "candidate.transcript.final",
                  turn_id: captureTurnIdRef.current,
                  text: cleanFinal,
                  client_event_id: makeEventId("br-f"),
                })
              );
            }
          } else {
            const merged = mergeTranscriptWithoutOverlap(candidateFinalTextRef.current, cleanInterim);
            setCandidateInterimText(merged.suffix);
            if (merged.suffix && wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  type: "candidate.transcript.partial",
                  turn_id: captureTurnIdRef.current,
                  text: merged.suffix,
                  client_event_id: makeEventId("br-p"),
                })
              );
            }
          }
        };
        recognition.onerror = (evt) => {
          if (evt.error !== "no-speech" && evt.error !== "aborted") {
            setVoiceError(
              `Speech recognition error (${evt.error}). Switch to Local Whisper or enter recovery response below.`
            );
            setVoiceState("recognition_error");
          }
        };
        recognition.onend = () => {
          if (isListeningRef.current) {
            try {
              recognition.start();
            } catch {
              // ignore restart race
            }
          }
        };
        recognition.start();
        recognitionRef.current = recognition;
      } else {
        // Server-side Local Whisper or Local Vosk streaming (zero speaker loopback via GainNode(0))
        const bufferSize = ctx.sampleRate <= 24000 ? 2048 : 4096;
        const processor = ctx.createScriptProcessor(bufferSize, 1, 1);
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0;

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(ctx.destination);

        processor.onaudioprocess = (ev: AudioProcessingEvent) => {
          if (!isListeningRef.current || wsRef.current?.readyState !== WebSocket.OPEN) return;
          const channel = ev.inputBuffer.getChannelData(0);
          const pcm16 = resampleMonoFloat32ToInt16(channel, ctx.sampleRate, 16000);
          if (pcm16.length > 0) {
            wsRef.current.send(pcm16.buffer);
          }
        };
        processorRef.current = processor;
        silentGainRef.current = silentGain;
      }

      isListeningRef.current = true;
      setIsMicMuted(false);
      setSpeechDetected(false);
      setVoiceState("candidate_listening");
      meterFrameRef.current = requestAnimationFrame(updateMeter);
    } catch (err) {
      const domErr = err as { name?: string; message?: string };
      if (domErr.name === "NotAllowedError" || domErr.name === "PermissionDeniedError") {
        setMicPermission("denied");
        setVoiceState("recognition_error");
        setVoiceError(
          "Microphone permission was denied. Enable mic access in browser settings or enter a recovery response below."
        );
      } else if (domErr.name === "NotFoundError" || domErr.name === "NotSupportedError") {
        setMicPermission("unsupported");
        setVoiceState("recognition_error");
        setVoiceError(
          "No microphone device detected or audio capture unsupported. Connect a mic or enter a recovery response below."
        );
      } else {
        setVoiceState("recognition_error");
        setVoiceError(domErr.message || "Unable to access microphone.");
      }
      setIsMicMuted(true);
    }
  }, [refreshAudioDevices, stopAiAudio, stopMicCapture, stopMicTest, triggerAutoEndOfSpeech]);

  useEffect(() => {
    startMicCaptureRef.current = startMicCapture;
  }, [startMicCapture]);

  const toggleMicTest = useCallback(async () => {
    if (isMicTestingRef.current) {
      stopMicTest();
      return;
    }
    if (isListeningRef.current) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission("unsupported");
      return;
    }

    setMicInputWarning(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedMicIdRef.current ? { deviceId: { exact: selectedMicIdRef.current } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      micTestStreamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      setMicLabel(track?.label || "Microphone verified");
      setMicPermission("granted");
      void refreshAudioDevices();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      micTestCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);

      isMicTestingRef.current = true;
      setIsMicTesting(true);
      const buf = new Float32Array(analyser.fftSize);
      const tick = () => {
        if (!isMicTestingRef.current) return;
        analyser.getFloatTimeDomainData(buf);
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < buf.length; i += 1) {
          const abs = Math.abs(buf[i]);
          if (abs > peak) peak = abs;
          sumSq += buf[i] * buf[i];
        }
        const rms = Math.sqrt(sumSq / buf.length);
        setAudioLevel(Number(Math.min(1, rms * 4.0).toFixed(3)));
        if (peak >= 0.98) {
          setMicInputWarning("Mic input is clipping; reduce gain or speak slightly further back.");
        }
        micTestFrameRef.current = requestAnimationFrame(tick);
      };
      micTestFrameRef.current = requestAnimationFrame(tick);
    } catch {
      setMicPermission("denied");
      setVoiceError("Unable to test microphone. Grant microphone permission first.");
    }
  }, [refreshAudioDevices, stopMicTest]);

  const finishAiPlaybackCycle = useCallback((fullText: string, allowAutoListen: boolean) => {
    isPlayingAudioRef.current = false;
    if (aiAnimFrameRef.current !== null) {
      cancelAnimationFrame(aiAnimFrameRef.current);
      aiAnimFrameRef.current = null;
    }
    setAiAudioLevel(0);
    setIsAiSpeaking(false);
    setLiveAiTranscript(fullText);

    if (sessionStatusRef.current === "active") {
      setVoiceState("ready");
      if (
        allowAutoListen &&
        autoListenRef.current &&
        micPermissionRef.current !== "denied" &&
        micPermissionRef.current !== "unsupported"
      ) {
        // 220ms acoustic tail delay so mic never captures trailing room echo of AI speaker output
        if (autoListenTimerRef.current) {
          clearTimeout(autoListenTimerRef.current);
        }
        autoListenTimerRef.current = setTimeout(() => {
          if (
            !isPlayingAudioRef.current &&
            sessionStatusRef.current === "active" &&
            autoListenRef.current
          ) {
            void startMicCaptureRef.current();
          }
        }, 220);
      }
    }
  }, []);

  const playWithHtmlAudioFallback = useCallback(
    (
      blob: Blob,
      fullText: string,
      boundaries: TTSWordBoundary[],
      allowAutoListen: boolean
    ) => {
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioElementRef.current = audio;

      isPlayingAudioRef.current = true;
      setIsAiSpeaking(true);
      setVoiceState("ai_speaking");
      setLiveAiTranscript(boundaries.length > 0 ? "" : fullText);

      const fullWords = fullText.split(/\s+/).filter(Boolean);
      const updateReveal = () => {
        if (!audioElementRef.current || boundaries.length === 0) return;
        const currentMs = audioElementRef.current.currentTime * 1000 + 80;
        const spokenCount = boundaries.filter((b) => b.offset_ms <= currentMs).length;
        if (spokenCount > 0) {
          const sliceCount = Math.min(
            fullWords.length,
            Math.max(spokenCount, Math.round((spokenCount / boundaries.length) * fullWords.length))
          );
          setLiveAiTranscript(fullWords.slice(0, sliceCount).join(" "));
        }
      };

      audio.ontimeupdate = updateReveal;
      audio.onended = () => {
        if (audioUrlRef.current) {
          URL.revokeObjectURL(audioUrlRef.current);
          audioUrlRef.current = null;
        }
        audioElementRef.current = null;
        finishAiPlaybackCycle(fullText, allowAutoListen);
      };
      audio.onerror = () => {
        setAiAudioLevel(0);
        isPlayingAudioRef.current = false;
        setLiveAiTranscript(fullText);
        setIsAiSpeaking(false);
        setVoiceError("Audio playback failed in this browser. Read the question transcript above.");
        if (sessionStatusRef.current === "active") {
          setVoiceState("ready");
        }
      };

      void audio.play().catch(() => {
        isPlayingAudioRef.current = false;
        setAiAudioLevel(0);
        setLiveAiTranscript(fullText);
        setIsAiSpeaking(false);
        setVoiceError(
          "Browser blocked automatic audio playback. Click 'Repeat Question' to hear the interviewer."
        );
        if (sessionStatusRef.current === "active") {
          setVoiceState("ready");
        }
      });
    },
    [finishAiPlaybackCycle]
  );

  const playBlobWithProgressiveTranscript = useCallback(
    (blob: Blob, fullText: string, boundaries: TTSWordBoundary[], allowAutoListen: boolean) => {
      stopAiAudio(false);

      const sharedCtx = getSharedAudioContext() || unlockSharedAudioOutput();
      if (sharedCtx && typeof sharedCtx.decodeAudioData === "function") {
        void (async () => {
          try {
            if (sharedCtx.state === "suspended") {
              await sharedCtx.resume();
            }
            const arrayBuf = await blob.arrayBuffer();
            const decoded = await sharedCtx.decodeAudioData(arrayBuf.slice(0));
            const source = sharedCtx.createBufferSource();
            source.buffer = decoded;

            const analyser = sharedCtx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            analyser.connect(sharedCtx.destination);

            audioSourceRef.current = source;
            aiAnalyserRef.current = analyser;
            isPlayingAudioRef.current = true;
            setIsAiSpeaking(true);
            setVoiceState("ai_speaking");
            setLiveAiTranscript(boundaries.length > 0 ? "" : fullText);

            const startTime = sharedCtx.currentTime;
            const freqData = new Uint8Array(analyser.frequencyBinCount);
            const fullWords = fullText.split(/\s+/).filter(Boolean);

            const tick = () => {
              if (!isPlayingAudioRef.current || !aiAnalyserRef.current) return;
              aiAnalyserRef.current.getByteFrequencyData(freqData);
              let sum = 0;
              for (let i = 0; i < freqData.length; i += 1) {
                sum += freqData[i];
              }
              const avgLevel = freqData.length > 0 ? Math.min(1, sum / (freqData.length * 140)) : 0;
              setAiAudioLevel(Number(avgLevel.toFixed(3)));

              if (boundaries.length > 0) {
                const elapsedMs = (sharedCtx.currentTime - startTime) * 1000 + 80;
                const spokenCount = boundaries.filter((b) => b.offset_ms <= elapsedMs).length;
                if (spokenCount > 0) {
                  const sliceCount = Math.min(
                    fullWords.length,
                    Math.max(
                      spokenCount,
                      Math.round((spokenCount / boundaries.length) * fullWords.length)
                    )
                  );
                  setLiveAiTranscript(fullWords.slice(0, sliceCount).join(" "));
                }
              }
              aiAnimFrameRef.current = requestAnimationFrame(tick);
            };

            source.onended = () => {
              audioSourceRef.current = null;
              aiAnalyserRef.current = null;
              finishAiPlaybackCycle(fullText, allowAutoListen);
            };

            source.start(0);
            aiAnimFrameRef.current = requestAnimationFrame(tick);
          } catch {
            playWithHtmlAudioFallback(blob, fullText, boundaries, allowAutoListen);
          }
        })();
        return;
      }

      playWithHtmlAudioFallback(blob, fullText, boundaries, allowAutoListen);
    },
    [finishAiPlaybackCycle, playWithHtmlAudioFallback, stopAiAudio]
  );

  useEffect(() => {
    playBlobRef.current = playBlobWithProgressiveTranscript;
  }, [playBlobWithProgressiveTranscript]);

  const speakWithBrowserFallback = useCallback(
    (fullText: string, allowAutoListen = true) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setLiveAiTranscript(fullText);
        if (sessionStatusRef.current === "active") {
          setVoiceState("ready");
        }
        return;
      }
      stopAiAudio(false);
      const utterance = new SpeechSynthesisUtterance(fullText);
      utterance.lang = "en-US";
      utterance.rate = 1.0;
      isPlayingAudioRef.current = true;
      setIsAiSpeaking(true);
      setVoiceState("ai_speaking");
      utterance.onend = () => {
        finishAiPlaybackCycle(fullText, allowAutoListen);
      };
      utterance.onerror = () => {
        finishAiPlaybackCycle(fullText, false);
      };
      window.speechSynthesis.speak(utterance);
    },
    [finishAiPlaybackCycle, stopAiAudio]
  );

  useEffect(() => {
    speakFallbackRef.current = speakWithBrowserFallback;
  }, [speakWithBrowserFallback]);

  const checkMediaDevices = useCallback(async () => {
    unlockSharedAudioOutput();
    setVoiceState("checking_permissions");
    setMicPermission("checking");
    setVoiceError(null);
    setMicInputWarning(null);

    try {
      const health = await voiceService.getHealth();
      setVoiceHealth(health);
      if (health.stt.provider === "local_whisper" && health.stt.providers?.local_whisper?.available) {
        setSelectedSttMode("local_whisper");
      } else if (health.stt.providers?.local_vosk?.available) {
        setSelectedSttMode("local_vosk");
      } else if (getBrowserSpeechRecognitionCtor()) {
        setSelectedSttMode("browser_web_speech");
      }
    } catch {
      // non-fatal
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission("unsupported");
      setVoiceState("ready");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedMicIdRef.current ? { deviceId: { exact: selectedMicIdRef.current } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const track = stream.getAudioTracks()[0];
      setMicLabel(track?.label || "Microphone verified");
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission("granted");
      await refreshAudioDevices();
    } catch (err) {
      const domErr = err as { name?: string };
      if (domErr.name === "NotAllowedError" || domErr.name === "PermissionDeniedError") {
        setMicPermission("denied");
        setVoiceError("Microphone access denied. Grant permission or use recovery input.");
      } else if (domErr.name === "NotFoundError") {
        setMicPermission("denied");
        setVoiceError("No microphone found. Connect a microphone or use recovery input.");
      } else {
        setMicPermission("denied");
      }
    } finally {
      setVoiceState(sessionStatusRef.current === "paused" ? "paused" : "ready");
    }
  }, [refreshAudioDevices]);

  // WebSocket lifecycle management
  useEffect(() => {
    if (!sessionId) return;
    let effectDisposed = false;
    shouldReconnectRef.current = true;

    const connectSocket = async (attempt = 0) => {
      if (effectDisposed || !shouldReconnectRef.current) return;
      setVoiceState((prev) =>
        attempt > 0 ? "reconnecting" : prev === "idle" ? "connecting" : prev
      );
      setReconnectAttempt(attempt);

      let token = getAccessToken();
      if (!token) {
        token = await refreshAccessToken();
      }
      if (effectDisposed || !shouldReconnectRef.current || !token) return;

      let wsUrl: string;
      try {
        wsUrl = resolveVoiceWebSocketUrl(sessionId);
      } catch {
        return;
      }

      if (effectDisposed || !shouldReconnectRef.current) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (effectDisposed || wsRef.current !== ws) {
          ws.close();
          return;
        }
        setReconnectAttempt(0);
        ws.send(JSON.stringify({ type: "auth", token: getAccessToken() || token }));
      };

      ws.onmessage = async (event: MessageEvent) => {
        if (effectDisposed || wsRef.current !== ws) return;
        if (typeof event.data !== "string") return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        const seq = typeof msg.seq === "number" ? msg.seq : 0;
        if (seq > 0 && seq <= lastSeqRef.current) {
          return;
        }
        if (seq > 0) {
          lastSeqRef.current = seq;
        }

        const evtType = String(msg.type || "");
        if (evtType === "interview.connected") {
          setWsConnected(true);
          setVoiceError(null);
          if (msg.stt) {
            const sttStatus = msg.stt as VoiceHealthStatus["stt"];
            setVoiceHealth((prev) => ({
              stt: sttStatus,
              tts: (msg.tts as VoiceHealthStatus["tts"]) || prev?.tts || {
                provider: "edge_tts",
                fallback_provider: "local_sapi",
                available: true,
                message: "",
                providers: {},
              },
            }));
            if (sttStatus.provider === "local_whisper") {
              setSelectedSttMode("local_whisper");
            } else if (sttStatus.provider === "local_vosk") {
              setSelectedSttMode("local_vosk");
            } else if (sttStatus.provider === "browser_web_speech") {
              setSelectedSttMode("browser_web_speech");
            }
          }
          if (msg.session) {
            const nextSession = msg.session as InterviewSessionDetail;
            sessionStatusRef.current = nextSession.status;
            onSessionUpdateRef.current(nextSession);
          }
          const activeTurnId = (msg.active_turn_id as string) || null;
          if (msg.active_turn_id !== undefined) {
            activeTurnIdRef.current = activeTurnId;
          }
          const segments = Array.isArray(msg.transcripts)
            ? (msg.transcripts as TranscriptSegmentItem[])
            : [];
          if (Array.isArray(msg.transcripts)) {
            setTranscriptHistory(segments);
          }

          const sessObj = msg.session as InterviewSessionDetail | undefined;
          if (sessObj?.status === "completed") {
            setVoiceState("completed");
          } else if (sessObj?.status === "paused") {
            setVoiceState("paused");
          } else {
            setVoiceState("ready");
          }

          // Automatically speak Turn 1 (or newly active un-spoken turn) when entering from /interviews/new
          if (sessObj?.status === "active" && activeTurnId) {
            const alreadyTranscribed = segments.some(
              (seg) =>
                seg.interview_turn_id === activeTurnId &&
                seg.speaker === "ai" &&
                seg.is_final
            );
            const activeTurn = sessObj.turns?.find((t) => t.id === activeTurnId);
            const qText = activeTurn?.question_text || sessObj.current_question || "";
            if (qText && !alreadyTranscribed && !spokenTurnIdsRef.current.has(activeTurnId)) {
              spokenTurnIdsRef.current.add(activeTurnId);
              setVoiceState("preparing_audio");
              ws.send(
                JSON.stringify({
                  type: "tts.repeat",
                  turn_id: activeTurnId,
                  text: qText,
                })
              );
            }
          }
        } else if (evtType === "ai.thinking") {
          awaitingFinalSttRef.current = false;
          isSubmittingTurnRef.current = false;
          stopMicCapture();
          setVoiceState("ai_thinking");
          setVoiceError(null);
        } else if (evtType === "ai.audio.preparing") {
          setVoiceState("preparing_audio");
        } else if (evtType === "interview.started") {
          isSubmittingTurnRef.current = false;
          awaitingFinalSttRef.current = false;
          partialFrozenRef.current = false;
          if (msg.session) {
            const nextSession = msg.session as InterviewSessionDetail;
            sessionStatusRef.current = nextSession.status;
            onSessionUpdateRef.current(nextSession);
          }
          const nextTurnId = (msg.active_turn_id as string) || null;
          activeTurnIdRef.current = nextTurnId;
          if (nextTurnId) {
            spokenTurnIdsRef.current.add(nextTurnId);
          }
          setCandidateFinalText("");
          setCandidateInterimText("");
          pendingSubmissionIdRef.current = makeEventId("sub");
          setVoiceState("preparing_audio");
        } else if (evtType === "interview.turn.updated") {
          isSubmittingTurnRef.current = false;
          awaitingFinalSttRef.current = false;
          partialFrozenRef.current = false;
          if (msg.session) {
            const nextSession = msg.session as InterviewSessionDetail;
            sessionStatusRef.current = nextSession.status;
            onSessionUpdateRef.current(nextSession);
          }
          const nextTurnId = (msg.active_turn_id as string) || null;
          activeTurnIdRef.current = nextTurnId;
          if (nextTurnId) {
            spokenTurnIdsRef.current.add(nextTurnId);
          }
          setCandidateFinalText("");
          setCandidateInterimText("");
          pendingSubmissionIdRef.current = makeEventId("sub");
          setVoiceState("preparing_audio");
        } else if (evtType === "ai.transcript.partial") {
          if (!isPlayingAudioRef.current && typeof msg.text === "string") {
            setLiveAiTranscript(msg.text);
          }
        } else if (evtType === "ai.audio.started") {
          const turnId = (msg.turn_id as string) || null;
          if (turnId) {
            spokenTurnIdsRef.current.add(turnId);
          }
          setActiveTtsProvider(String(msg.provider || ""));
          setActiveVoiceName(String(msg.voice || ""));
          audioBufferRef.current = {
            turnId,
            mimeType: String(msg.mime_type || "audio/mpeg"),
            provider: String(msg.provider || ""),
            voice: String(msg.voice || ""),
            fullText: String(msg.full_text || ""),
            boundaries: Array.isArray(msg.word_boundaries)
              ? (msg.word_boundaries as TTSWordBoundary[])
              : [],
            chunks: [],
          };
        } else if (evtType === "ai.audio.chunk" && audioBufferRef.current) {
          if (typeof msg.data_base64 === "string") {
            audioBufferRef.current.chunks.push(msg.data_base64);
          }
        } else if (evtType === "ai.audio.completed") {
          const buf = audioBufferRef.current;
          audioBufferRef.current = null;
          if (buf && !msg.cancelled && buf.chunks.length > 0) {
            const blob = base64ChunksToBlob(buf.chunks, buf.mimeType);
            cachedQuestionAudioRef.current = {
              text: buf.fullText,
              blob,
              boundaries: buf.boundaries,
              fullText: buf.fullText,
            };
            playBlobRef.current(blob, buf.fullText, buf.boundaries, true);
          }
        } else if (evtType === "ai.transcript.final") {
          if (typeof msg.text === "string") {
            if (!isPlayingAudioRef.current) {
              setLiveAiTranscript(msg.text);
              if (sessionStatusRef.current === "active") {
                setVoiceState("ready");
              }
            }
          }
          if (msg.segment) {
            const seg = msg.segment as TranscriptSegmentItem;
            setTranscriptHistory((prev) =>
              prev.some((item) => item.id === seg.id) ? prev : [...prev, seg]
            );
          }
        } else if (evtType === "candidate.transcript.partial") {
          if (partialFrozenRef.current) {
            return;
          }
          const turnId = (msg.turn_id as string) || null;
          if (turnId && activeTurnIdRef.current && turnId !== activeTurnIdRef.current) {
            return;
          }
          const committed =
            typeof msg.committed_text === "string"
              ? msg.committed_text
              : candidateFinalTextRef.current;
          const partial =
            typeof msg.partial_text === "string"
              ? msg.partial_text
              : typeof msg.text === "string"
                ? msg.text
                : "";
          const merged = mergeTranscriptWithoutOverlap(committed, partial);
          if (merged.committed) {
            setCandidateFinalText(merged.committed);
          }
          setCandidateInterimText(merged.suffix);
          if (merged.suffix || merged.committed) {
            lastSpeechActivityAtRef.current = Date.now();
            hasDetectedSpeechRef.current = true;
            setSpeechDetected(true);
            setSilenceCountdownMs(0);
            if (isListeningRef.current && voiceStateRef.current !== "speech_detected") {
              setVoiceState("speech_detected");
            }
          }
        } else if (evtType === "candidate.transcript.final") {
          const turnId = (msg.turn_id as string) || null;
          if (turnId && activeTurnIdRef.current && turnId !== activeTurnIdRef.current) {
            return;
          }
          if (sttFinalizeTimerRef.current) {
            clearTimeout(sttFinalizeTimerRef.current);
            sttFinalizeTimerRef.current = null;
          }

          const isExplicitEmpty = Boolean(msg.empty);
          const authoritative =
            typeof msg.committed_text === "string" && msg.committed_text.trim()
              ? msg.committed_text.trim()
              : typeof msg.text === "string"
                ? msg.text.trim()
                : "";

          if (!isExplicitEmpty && authoritative) {
            setCandidateInterimText("");
            setCandidateFinalText(authoritative);
          }

          if (msg.segment) {
            const seg = msg.segment as TranscriptSegmentItem;
            setTranscriptHistory((prev) =>
              prev.some((item) => item.id === seg.id) ? prev : [...prev, seg]
            );
          }

          if (awaitingFinalSttRef.current) {
            awaitingFinalSttRef.current = false;
            const textToSubmit =
              authoritative ||
              `${candidateFinalTextRef.current} ${candidateInterimTextRef.current}`.trim();
            if (textToSubmit.length >= 2) {
              void finishAnswerRef.current(textToSubmit);
            } else if (sessionStatusRef.current === "active") {
              // Silence/noise only — do NOT submit empty answer; resume listening cleanly
              setVoiceError(null);
              void startMicCaptureRef.current();
            }
          } else if (authoritative) {
            lastSpeechActivityAtRef.current = Date.now();
            hasDetectedSpeechRef.current = true;
            setSpeechDetected(true);
            setSilenceCountdownMs(0);
          }
        } else if (evtType === "candidate.answer.completed") {
          setCandidateInterimText("");
          setVoiceState("answer_submitted");
          if (msg.segment) {
            const seg = msg.segment as TranscriptSegmentItem;
            setTranscriptHistory((prev) =>
              prev.some((item) => item.id === seg.id) ? prev : [...prev, seg]
            );
          }
        } else if (evtType === "interview.paused") {
          awaitingFinalSttRef.current = false;
          isSubmittingTurnRef.current = false;
          stopMicTest();
          stopMicCapture();
          stopAiAudio(false);
          setVoiceState("paused");
          if (msg.session) onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
        } else if (evtType === "interview.resumed") {
          setVoiceState("ready");
          if (msg.session) onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
        } else if (evtType === "interview.completed") {
          shouldReconnectRef.current = false;
          awaitingFinalSttRef.current = false;
          isSubmittingTurnRef.current = false;
          stopMicTest();
          stopMicCapture();
          stopAiAudio(false);
          if (cameraStreamRef.current) {
            cameraStreamRef.current.getTracks().forEach((t) => t.stop());
            cameraStreamRef.current = null;
            setCameraStream(null);
            setCameraEnabled(false);
          }
          setVoiceState("completed");
          setFullscreenExitedAt(null);
          void exitInterviewFullscreen();
          if (msg.session) onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
          ws.close();
        } else if (evtType === "interview.error") {
          isSubmittingTurnRef.current = false;
          awaitingFinalSttRef.current = false;
          const code = String(msg.code || "");
          const errMsg = String(msg.message || "Voice session encountered an issue.");
          if (code === "token_expired") {
            const nextToken = await refreshAccessToken();
            if (nextToken && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "auth.refresh", token: nextToken }));
              return;
            }
          }
          if (code === "tts_unavailable" && liveAiTranscriptRef.current) {
            speakFallbackRef.current(liveAiTranscriptRef.current, true);
          }
          setVoiceError(errMsg);
          onErrorMessageRef.current(errMsg);
          if (msg.session) {
            const nextSession = msg.session as InterviewSessionDetail;
            sessionStatusRef.current = nextSession.status;
            onSessionUpdateRef.current(nextSession);
          }
          if (sessionStatusRef.current === "active") {
            setVoiceState(code === "stt_unavailable" ? "recognition_error" : "ready");
          }
        }
      };

      ws.onclose = (ev) => {
        if (effectDisposed || wsRef.current !== ws) return;
        setWsConnected(false);
        wsRef.current = null;
        if (!shouldReconnectRef.current) return;
        if (
          ev.code === 4401 ||
          ev.code === 4403 ||
          sessionStatusRef.current === "completed" ||
          sessionStatusRef.current === "cancelled"
        ) {
          return;
        }
        if (attempt < 5) {
          const delay = Math.min(8000, 1000 * Math.pow(2, attempt));
          setVoiceState("reconnecting");
          reconnectTimerRef.current = setTimeout(() => {
            if (effectDisposed || !shouldReconnectRef.current) return;
            lastSeqRef.current = 0;
            void connectSocket(attempt + 1);
          }, delay);
        } else {
          setVoiceState("error");
          setVoiceError(
            "Real-time connection lost. Reconnecting failed—answers are still saved via HTTP."
          );
        }
      };
    };

    void connectSocket(0);

    return () => {
      effectDisposed = true;
      shouldReconnectRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (sttFinalizeTimerRef.current) {
        clearTimeout(sttFinalizeTimerRef.current);
      }
      if (autoListenTimerRef.current) {
        clearTimeout(autoListenTimerRef.current);
      }
      stopMicTest();
      stopMicCapture();
      stopAiAudio(false);
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (wsRef.current) {
        const currentWs = wsRef.current;
        wsRef.current = null;
        currentWs.onopen = null;
        currentWs.onmessage = null;
        currentWs.onclose = null;
        currentWs.close();
      }
    };
  }, [sessionId, stopAiAudio, stopMicCapture, stopMicTest]);

  const toggleMic = useCallback(async () => {
    unlockSharedAudioOutput();
    if (isListeningRef.current) {
      stopMicCapture();
      if (candidateFinalTextRef.current.trim()) {
        setVoiceState("candidate_reviewing");
      } else if (sessionStatusRef.current === "active") {
        setVoiceState("ready");
      }
    } else {
      await startMicCapture();
    }
  }, [startMicCapture, stopMicCapture]);

  const startInterviewVoice = useCallback(async () => {
    unlockSharedAudioOutput();
    stopMicTest();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      setVoiceState("ai_thinking");
      wsRef.current.send(JSON.stringify({ type: "interview.start" }));
      return true;
    }
    return false;
  }, [stopMicTest]);

  const finishAnswer = useCallback(
    async (explicitText?: string) => {
      if (isSubmittingTurnRef.current) return false;
      unlockSharedAudioOutput();
      if (isListeningRef.current) {
        stopMicCapture({ finalizeRequested: false });
      }
      const combined = (
        explicitText ?? `${candidateFinalTextRef.current} ${candidateInterimTextRef.current}`.trim()
      ).trim();

      if (combined.length < 2) {
        const msg = "Please speak or provide an answer before submitting.";
        setVoiceError(msg);
        onErrorMessage(msg);
        return false;
      }

      isSubmittingTurnRef.current = true;
      partialFrozenRef.current = true;
      setVoiceError(null);
      onErrorMessage(null);
      setVoiceState("submitting_answer");
      setCandidateFinalText(combined);
      setCandidateInterimText("");

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "candidate.answer.complete",
            turn_id: activeTurnIdRef.current,
            answer: combined,
            submission_id: pendingSubmissionIdRef.current,
          })
        );
        return true;
      }

      // Reliable HTTP fallback if WebSocket is reconnecting/unavailable
      if (!sessionId) {
        isSubmittingTurnRef.current = false;
        return false;
      }
      try {
        const res = await interviewService.submitAnswer(
          sessionId,
          combined,
          pendingSubmissionIdRef.current
        );
        onSessionUpdate(res.session);
        pendingSubmissionIdRef.current = makeEventId("sub");
        setCandidateFinalText("");
        isSubmittingTurnRef.current = false;
        if (res.session.status === "completed") {
          setVoiceState("completed");
          void exitInterviewFullscreen();
        } else {
          setVoiceState("ready");
        }
        return true;
      } catch (err) {
        const { message } = extractApiError(err, "Unable to process answer.");
        setVoiceError(message);
        onErrorMessage(message);
        isSubmittingTurnRef.current = false;
        setVoiceState("recognition_error");
        return false;
      }
    },
    [onErrorMessage, onSessionUpdate, sessionId, stopMicCapture]
  );

  useEffect(() => {
    finishAnswerRef.current = finishAnswer;
  }, [finishAnswer]);

  const repeatQuestion = useCallback(async () => {
    unlockSharedAudioOutput();
    const questionText = liveAiTranscript || session?.current_question;
    if (!questionText || !sessionId) return;

    const cached = cachedQuestionAudioRef.current;
    if (cached && cached.text === questionText) {
      playBlobWithProgressiveTranscript(cached.blob, cached.fullText, cached.boundaries, false);
      return;
    }

    setVoiceState("preparing_audio");

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "tts.repeat",
          turn_id: activeTurnIdRef.current,
          text: questionText,
        })
      );
      return;
    }

    try {
      const tts = await voiceService.synthesizeSpeech(sessionId, questionText);
      const blob = base64ChunksToBlob([tts.audio_base64], tts.mime_type);
      cachedQuestionAudioRef.current = {
        text: questionText,
        blob,
        boundaries: tts.word_boundaries,
        fullText: questionText,
      };
      setActiveTtsProvider(tts.provider);
      setActiveVoiceName(tts.voice);
      playBlobWithProgressiveTranscript(blob, questionText, tts.word_boundaries, false);
    } catch {
      speakWithBrowserFallback(questionText, false);
    }
  }, [
    liveAiTranscript,
    playBlobWithProgressiveTranscript,
    session?.current_question,
    sessionId,
    speakWithBrowserFallback,
  ]);

  const pauseInterviewVoice = useCallback(async () => {
    awaitingFinalSttRef.current = false;
    isSubmittingTurnRef.current = false;
    stopMicTest();
    stopMicCapture();
    stopAiAudio(true);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "interview.pause" }));
      return true;
    }
    return false;
  }, [stopAiAudio, stopMicCapture, stopMicTest]);

  const resumeInterviewVoice = useCallback(async () => {
    unlockSharedAudioOutput();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "interview.resume" }));
      return true;
    }
    return false;
  }, []);

  const endInterviewVoice = useCallback(async () => {
    shouldReconnectRef.current = false;
    awaitingFinalSttRef.current = false;
    isSubmittingTurnRef.current = false;
    stopMicTest();
    stopMicCapture();
    stopAiAudio(true);
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      setCameraStream(null);
      setCameraEnabled(false);
    }
    setFullscreenExitedAt(null);
    void exitInterviewFullscreen();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "interview.end" }));
      return true;
    }
    return false;
  }, [stopAiAudio, stopMicCapture, stopMicTest]);

  const retryTurnVoice = useCallback(async () => {
    unlockSharedAudioOutput();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      setVoiceState("ai_thinking");
      wsRef.current.send(JSON.stringify({ type: "interview.retry_turn" }));
      return true;
    }
    return false;
  }, []);

  const toggleCamera = useCallback(async () => {
    if (cameraEnabled && cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      setCameraStream(null);
      setCameraEnabled(false);
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setVoiceError("Camera preview is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      cameraStreamRef.current = stream;
      setCameraStream(stream);
      setCameraEnabled(true);
    } catch {
      setVoiceError("Camera permission denied or no webcam available.");
    }
  }, [cameraEnabled]);

  return {
    voiceState,
    wsConnected,
    reconnectAttempt,
    micPermission,
    micLabel,
    audioInputDevices,
    selectedMicId,
    setSelectedMicId,
    isMicTesting,
    toggleMicTest,
    micInputWarning,
    speakerReady,
    browserSpeechSupported,
    voiceHealth,
    selectedSttMode,
    setSelectedSttMode,
    autoListenAfterQuestion,
    setAutoListenAfterQuestion,
    silenceThresholdMs,
    setSilenceThresholdMs,
    silenceCountdownMs,
    isMicMuted,
    isListening: !isMicMuted,
    speechDetected,
    audioLevel,
    aiAudioLevel,
    silenceSeconds,
    isTabHidden,
    isFullscreen,
    fullscreenError,
    fullscreenExitedAt,
    liveAiTranscript,
    isAiSpeaking,
    activeTtsProvider,
    activeVoiceName,
    candidateFinalText,
    setCandidateFinalText,
    candidateInterimText,
    transcriptHistory,
    voiceError,
    setVoiceError,
    cameraEnabled,
    cameraStream,
    activeMicStream,
    checkMediaDevices,
    enterFullscreen,
    exitFullscreen,
    toggleMic,
    startInterviewVoice,
    finishAnswer,
    repeatQuestion,
    stopAiAudio: () => stopAiAudio(true),
    pauseInterviewVoice,
    resumeInterviewVoice,
    endInterviewVoice,
    retryTurnVoice,
    toggleCamera,
  };
}
