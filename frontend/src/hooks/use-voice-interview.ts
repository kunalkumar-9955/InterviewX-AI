"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { extractApiError, refreshAccessToken } from "@/lib/api-client";
import { getAccessToken } from "@/lib/token-store";
import { interviewService } from "@/services/interview.service";
import { resolveVoiceWebSocketUrl, voiceService } from "@/services/voice.service";
import type { InterviewSessionDetail } from "@/types/interview";
import type {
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

function downsampleToInt16(input: Float32Array, inputSampleRate: number, targetSampleRate: number): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const srcIdx = Math.min(input.length - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, input[srcIdx]));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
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
  const [speakerReady, setSpeakerReady] = useState<boolean>(true);
  const [browserSpeechSupported, setBrowserSpeechSupported] = useState<boolean>(false);

  const [voiceHealth, setVoiceHealth] = useState<VoiceHealthStatus | null>(null);
  const [selectedSttMode, setSelectedSttMode] = useState<"local_vosk" | "browser_web_speech">(
    "local_vosk"
  );
  const [autoListenAfterQuestion, setAutoListenAfterQuestion] = useState(true);

  const [isMicMuted, setIsMicMuted] = useState(true);
  const [audioLevel, setAudioLevel] = useState(0);
  const [silenceSeconds, setSilenceSeconds] = useState(0);
  const [isTabHidden, setIsTabHidden] = useState(false);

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

  const wsRef = useRef<WebSocket | null>(null);
  const shouldReconnectRef = useRef(true);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSeqRef = useRef<number>(0);
  const activeTurnIdRef = useRef<string | null>(null);
  const pendingSubmissionIdRef = useRef<string>(makeEventId("sub"));
  const voiceStateRef = useRef<VoiceState>("idle");
  const isListeningRef = useRef(false);
  const autoListenRef = useRef(true);
  const selectedSttRef = useRef<STTProviderName>("local_vosk");

  const audioBufferRef = useRef<PendingAiAudioBuffer | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const cachedQuestionAudioRef = useRef<{ text: string; blob: Blob; boundaries: TTSWordBoundary[]; fullText: string } | null>(
    null
  );

  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const silenceStartRef = useRef<number | null>(null);
  const sessionStatusRef = useRef<string | undefined>(session?.status);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const syncedQuestionKeyRef = useRef<string>("");
  const liveAiTranscriptRef = useRef<string>("");
  const micPermissionRef = useRef<DevicePermissionState>("unknown");
  const playBlobRef = useRef<(blob: Blob, fullText: string, boundaries: TTSWordBoundary[], allowAutoListen: boolean) => void>(() => {});
  const speakFallbackRef = useRef<(fullText: string) => void>(() => {});
  const onSessionUpdateRef = useRef(onSessionUpdate);
  const onErrorMessageRef = useRef(onErrorMessage);

  useEffect(() => {
    liveAiTranscriptRef.current = liveAiTranscript;
  }, [liveAiTranscript]);

  useEffect(() => {
    micPermissionRef.current = micPermission;
  }, [micPermission]);

  useEffect(() => {
    onSessionUpdateRef.current = onSessionUpdate;
    onErrorMessageRef.current = onErrorMessage;
  }, [onErrorMessage, onSessionUpdate]);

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
    sessionStatusRef.current = session?.status;
    if (session?.turns) {
      const pending = session.turns.find((t) => !t.spoken_response) ?? null;
      activeTurnIdRef.current = pending?.id ?? null;
      const nextQuestion = pending?.question_text || session.current_question || "";
      const nextKey = `${pending?.id ?? "none"}:${nextQuestion}`;
      if (nextQuestion && nextKey !== syncedQuestionKeyRef.current && !audioElementRef.current) {
        syncedQuestionKeyRef.current = nextKey;
        setLiveAiTranscript(nextQuestion);
      }
    }
  }, [session]);

  useEffect(() => {
    setBrowserSpeechSupported(Boolean(getBrowserSpeechRecognitionCtor()));
    setSpeakerReady(typeof window !== "undefined" && typeof Audio !== "undefined");

    const onVisChange = () => setIsTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, []);

  const stopAiAudio = useCallback(() => {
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
    setIsAiSpeaking(false);
  }, []);

  const stopMicCapture = useCallback(() => {
    isListeningRef.current = false;
    setIsMicMuted(true);
    setAudioLevel(0);
    setSilenceSeconds(0);
    silenceStartRef.current = null;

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
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "candidate.audio.stopped",
          turn_id: activeTurnIdRef.current,
        })
      );
    }
  }, []);

  const startMicCapture = useCallback(async () => {
    if (isListeningRef.current) return;
    if (sessionStatusRef.current !== "active") return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission("unsupported");
      setVoiceError("This browser does not support microphone capture. You can type your answer below.");
      return;
    }

    stopAiAudio();
    setVoiceError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      setMicLabel(track?.label || "Microphone ready");
      setMicPermission("granted");

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      analyserRef.current = analyser;

      // Measure genuine RMS energy for audio meter & silence timer
      const timeData = new Float32Array(analyser.fftSize);
      const updateMeter = () => {
        if (!isListeningRef.current || !analyserRef.current) return;
        analyserRef.current.getFloatTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          sumSq += timeData[i] * timeData[i];
        }
        const rms = Math.min(1, Math.sqrt(sumSq / timeData.length) * 3.5);
        setAudioLevel(Number(rms.toFixed(3)));
        if (rms < 0.04) {
          if (silenceStartRef.current === null) {
            silenceStartRef.current = Date.now();
          }
          setSilenceSeconds(Math.floor((Date.now() - silenceStartRef.current) / 1000));
        } else {
          silenceStartRef.current = null;
          setSilenceSeconds(0);
        }
        meterFrameRef.current = requestAnimationFrame(updateMeter);
      };

      const sttMode = selectedSttRef.current;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "candidate.audio.started",
            turn_id: activeTurnIdRef.current,
            stt_provider: sttMode,
            sample_rate: 16000,
          })
        );
      }

      if (sttMode === "browser_web_speech") {
        const SpeechCtor = getBrowserSpeechRecognitionCtor();
        if (!SpeechCtor) {
          setVoiceError("Browser Web Speech API unavailable. Switching to offline Vosk or typed input.");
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
          setCandidateInterimText(cleanInterim);
          if (cleanInterim && wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "candidate.transcript.partial",
                turn_id: activeTurnIdRef.current,
                text: cleanInterim,
                client_event_id: makeEventId("br-p"),
              })
            );
          }
          const cleanFinal = addedFinal.trim();
          if (cleanFinal) {
            setCandidateInterimText("");
            setCandidateFinalText((prev) => (prev ? `${prev} ${cleanFinal}` : cleanFinal));
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  type: "candidate.transcript.final",
                  turn_id: activeTurnIdRef.current,
                  text: cleanFinal,
                  client_event_id: makeEventId("br-f"),
                })
              );
            }
          }
        };
        recognition.onerror = (evt) => {
          if (evt.error !== "no-speech" && evt.error !== "aborted") {
            setVoiceError(`Speech recognition error (${evt.error}). You can edit/type below or switch to Local Vosk.`);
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
      } else if (sttMode === "local_vosk") {
        const processor = ctx.createScriptProcessor(4096, 1, 1);
        source.connect(processor);
        processor.connect(ctx.destination);
        processor.onaudioprocess = (ev: AudioProcessingEvent) => {
          if (!isListeningRef.current || wsRef.current?.readyState !== WebSocket.OPEN) return;
          const channel = ev.inputBuffer.getChannelData(0);
          const pcm16 = downsampleToInt16(channel, ctx.sampleRate, 16000);
          wsRef.current.send(pcm16.buffer);
        };
        processorRef.current = processor;
      }

      isListeningRef.current = true;
      setIsMicMuted(false);
      setVoiceState("candidate_listening");
      meterFrameRef.current = requestAnimationFrame(updateMeter);
    } catch (err) {
      const domErr = err as { name?: string; message?: string };
      if (domErr.name === "NotAllowedError" || domErr.name === "PermissionDeniedError") {
        setMicPermission("denied");
        setVoiceError("Microphone permission was denied. Enable mic access in browser settings or type your answer.");
      } else if (domErr.name === "NotFoundError") {
        setMicPermission("denied");
        setVoiceError("No microphone device detected. Connect a microphone or type your answer below.");
      } else {
        setVoiceError(domErr.message || "Unable to access microphone.");
      }
      setIsMicMuted(true);
    }
  }, [stopAiAudio]);

  const playBlobWithProgressiveTranscript = useCallback(
    (blob: Blob, fullText: string, boundaries: TTSWordBoundary[], allowAutoListen: boolean) => {
      stopAiAudio();
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioElementRef.current = audio;

      setIsAiSpeaking(true);
      setVoiceState("ai_speaking");
      if (boundaries.length > 0) {
        setLiveAiTranscript("");
      } else {
        setLiveAiTranscript(fullText);
      }

      const updateReveal = () => {
        if (!audioElementRef.current || boundaries.length === 0) return;
        const currentMs = audioElementRef.current.currentTime * 1000 + 80;
        const revealedWords = boundaries
          .filter((b) => b.offset_ms <= currentMs)
          .map((b) => b.text);
        if (revealedWords.length > 0) {
          setLiveAiTranscript(revealedWords.join(" "));
        }
      };

      audio.ontimeupdate = updateReveal;
      audio.onended = () => {
        setLiveAiTranscript(fullText);
        setIsAiSpeaking(false);
        if (audioUrlRef.current) {
          URL.revokeObjectURL(audioUrlRef.current);
          audioUrlRef.current = null;
        }
        audioElementRef.current = null;
        if (sessionStatusRef.current === "active") {
          setVoiceState("ready");
          if (allowAutoListen && autoListenRef.current && micPermissionRef.current === "granted") {
            void startMicCapture();
          }
        }
      };
      audio.onerror = () => {
        setLiveAiTranscript(fullText);
        setIsAiSpeaking(false);
        setVoiceError("Audio playback failed in this browser. Read the question transcript above.");
        if (sessionStatusRef.current === "active") {
          setVoiceState("ready");
        }
      };

      void audio.play().catch(() => {
        // Browser autoplay blocked before user gesture; show transcript cleanly & keep Repeat active
        setLiveAiTranscript(fullText);
        setIsAiSpeaking(false);
        setVoiceError("Click 'Repeat Question' to play audio (browser blocked automatic playback).");
        if (sessionStatusRef.current === "active") {
          setVoiceState("ready");
        }
      });
    },
    [startMicCapture, stopAiAudio]
  );

  useEffect(() => {
    playBlobRef.current = playBlobWithProgressiveTranscript;
  }, [playBlobWithProgressiveTranscript]);

  const speakWithBrowserFallback = useCallback(
    (fullText: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setLiveAiTranscript(fullText);
        return;
      }
      stopAiAudio();
      const utterance = new SpeechSynthesisUtterance(fullText);
      utterance.lang = "en-US";
      utterance.rate = 1.0;
      setIsAiSpeaking(true);
      setVoiceState("ai_speaking");
      utterance.onend = () => {
        setLiveAiTranscript(fullText);
        setIsAiSpeaking(false);
        if (sessionStatusRef.current === "active") {
          setVoiceState("ready");
        }
      };
      window.speechSynthesis.speak(utterance);
    },
    [stopAiAudio]
  );

  useEffect(() => {
    speakFallbackRef.current = speakWithBrowserFallback;
  }, [speakWithBrowserFallback]);

  const checkMediaDevices = useCallback(async () => {
    setVoiceState("checking_permissions");
    setMicPermission("checking");
    setVoiceError(null);

    try {
      const health = await voiceService.getHealth();
      setVoiceHealth(health);
      if (!health.stt.providers?.local_vosk?.available && getBrowserSpeechRecognitionCtor()) {
        setSelectedSttMode("browser_web_speech");
      } else if (health.stt.provider === "browser_web_speech") {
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const track = stream.getAudioTracks()[0];
      setMicLabel(track?.label || "Microphone verified");
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission("granted");

      if (navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasAudioOut = devices.some((d) => d.kind === "audiooutput");
        setSpeakerReady(hasAudioOut || typeof Audio !== "undefined");
      }
    } catch (err) {
      const domErr = err as { name?: string };
      if (domErr.name === "NotAllowedError" || domErr.name === "PermissionDeniedError") {
        setMicPermission("denied");
        setVoiceError("Microphone access denied. Grant permission or use typed answers.");
      } else if (domErr.name === "NotFoundError") {
        setMicPermission("denied");
        setVoiceError("No microphone found. You can still type answers.");
      } else {
        setMicPermission("denied");
      }
    } finally {
      setVoiceState(sessionStatusRef.current === "paused" ? "paused" : "ready");
    }
  }, []);

  // WebSocket lifecycle management
  useEffect(() => {
    if (!sessionId) return;
    shouldReconnectRef.current = true;

    const connectSocket = async (attempt = 0) => {
      if (!shouldReconnectRef.current) return;
      setVoiceState((prev) => (attempt > 0 ? "reconnecting" : prev === "idle" ? "connecting" : prev));
      setReconnectAttempt(attempt);

      let token = getAccessToken();
      if (!token) {
        token = await refreshAccessToken();
      }
      if (!token) return;

      let wsUrl: string;
      try {
        wsUrl = resolveVoiceWebSocketUrl(sessionId);
      } catch {
        return;
      }

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setReconnectAttempt(0);
        ws.send(JSON.stringify({ type: "auth", token: getAccessToken() || token }));
      };

      ws.onmessage = async (event: MessageEvent) => {
        if (typeof event.data !== "string") return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        const seq = typeof msg.seq === "number" ? msg.seq : 0;
        if (seq > 0 && seq <= lastSeqRef.current) {
          return; // Deduplicate out-of-order / replayed sequences
        }
        if (seq > 0) {
          lastSeqRef.current = seq;
        }

        const evtType = String(msg.type || "");
        if (evtType === "interview.connected") {
          setWsConnected(true);
          setVoiceError(null);
          if (msg.session) {
            onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
          }
          if (msg.active_turn_id !== undefined) {
            activeTurnIdRef.current = (msg.active_turn_id as string) || null;
          }
          if (Array.isArray(msg.transcripts)) {
            setTranscriptHistory(msg.transcripts as TranscriptSegmentItem[]);
          }
          const sessObj = msg.session as InterviewSessionDetail | undefined;
          if (sessObj?.status === "completed") {
            setVoiceState("completed");
          } else if (sessObj?.status === "paused") {
            setVoiceState("paused");
          } else {
            setVoiceState("ready");
          }
        } else if (evtType === "ai.thinking") {
          stopMicCapture();
          setVoiceState("ai_thinking");
          setVoiceError(null);
        } else if (evtType === "interview.started") {
          if (msg.session) {
            onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
          }
          activeTurnIdRef.current = (msg.active_turn_id as string) || null;
          setCandidateFinalText("");
          setCandidateInterimText("");
          pendingSubmissionIdRef.current = makeEventId("sub");
        } else if (evtType === "interview.turn.updated") {
          if (msg.session) {
            onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
          }
          activeTurnIdRef.current = (msg.active_turn_id as string) || null;
          setCandidateFinalText("");
          setCandidateInterimText("");
          pendingSubmissionIdRef.current = makeEventId("sub");
        } else if (evtType === "ai.transcript.partial") {
          if (!audioElementRef.current && typeof msg.text === "string") {
            setLiveAiTranscript(msg.text);
          }
        } else if (evtType === "ai.audio.started") {
          setActiveTtsProvider(String(msg.provider || ""));
          setActiveVoiceName(String(msg.voice || ""));
          audioBufferRef.current = {
            turnId: (msg.turn_id as string) || null,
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
            if (!audioElementRef.current) {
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
          if (typeof msg.text === "string") {
            setCandidateInterimText(msg.text);
          }
        } else if (evtType === "candidate.transcript.final") {
          if (typeof msg.text === "string") {
            setCandidateInterimText("");
            setCandidateFinalText(msg.text);
          }
          if (msg.segment) {
            const seg = msg.segment as TranscriptSegmentItem;
            setTranscriptHistory((prev) =>
              prev.some((item) => item.id === seg.id) ? prev : [...prev, seg]
            );
          }
        } else if (evtType === "candidate.answer.completed") {
          setCandidateInterimText("");
          if (msg.segment) {
            const seg = msg.segment as TranscriptSegmentItem;
            setTranscriptHistory((prev) =>
              prev.some((item) => item.id === seg.id) ? prev : [...prev, seg]
            );
          }
        } else if (evtType === "interview.paused") {
          stopMicCapture();
          stopAiAudio();
          setVoiceState("paused");
          if (msg.session) onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
        } else if (evtType === "interview.resumed") {
          setVoiceState("ready");
          if (msg.session) onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
        } else if (evtType === "interview.completed") {
          stopMicCapture();
          stopAiAudio();
          setVoiceState("completed");
          if (msg.session) onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
        } else if (evtType === "interview.error") {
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
            speakFallbackRef.current(liveAiTranscriptRef.current);
          }
          setVoiceError(errMsg);
          onErrorMessageRef.current(errMsg);
          if (msg.session) {
            onSessionUpdateRef.current(msg.session as InterviewSessionDetail);
          }
          if (sessionStatusRef.current === "active") {
            setVoiceState("ready");
          }
        }
      };

      ws.onclose = (ev) => {
        setWsConnected(false);
        wsRef.current = null;
        if (!shouldReconnectRef.current) return;
        if (ev.code === 4401 || ev.code === 4403 || sessionStatusRef.current === "completed") {
          return;
        }
        if (attempt < 5) {
          const delay = Math.min(8000, 1000 * Math.pow(2, attempt));
          setVoiceState("reconnecting");
          reconnectTimerRef.current = setTimeout(() => {
            lastSeqRef.current = 0;
            void connectSocket(attempt + 1);
          }, delay);
        } else {
          setVoiceState("error");
          setVoiceError("Real-time connection lost. Reconnecting failed—answers are still saved via HTTP.");
        }
      };
    };

    void connectSocket(0);

    return () => {
      shouldReconnectRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      stopMicCapture();
      stopAiAudio();
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [sessionId, stopAiAudio, stopMicCapture]);

  const toggleMic = useCallback(async () => {
    if (isListeningRef.current) {
      stopMicCapture();
      if (candidateFinalText.trim()) {
        setVoiceState("candidate_reviewing");
      } else if (sessionStatusRef.current === "active") {
        setVoiceState("ready");
      }
    } else {
      await startMicCapture();
    }
  }, [candidateFinalText, startMicCapture, stopMicCapture]);

  const startInterviewVoice = useCallback(async () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      setVoiceState("ai_thinking");
      wsRef.current.send(JSON.stringify({ type: "interview.start" }));
      return true;
    }
    return false;
  }, []);

  const finishAnswer = useCallback(
    async (explicitText?: string) => {
      stopMicCapture();
      const combined = (
        explicitText ??
        `${candidateFinalText} ${candidateInterimText}`.trim()
      ).trim();

      if (combined.length < 2) {
        const msg = "Please speak or type an answer before finishing.";
        setVoiceError(msg);
        onErrorMessage(msg);
        return false;
      }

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

      // Reliable HTTP fallback if WebSocket is reconnecting
      if (!sessionId) return false;
      try {
        const res = await interviewService.submitAnswer(
          sessionId,
          combined,
          pendingSubmissionIdRef.current
        );
        onSessionUpdate(res.session);
        pendingSubmissionIdRef.current = makeEventId("sub");
        setCandidateFinalText("");
        if (res.session.status === "completed") {
          setVoiceState("completed");
        } else {
          setVoiceState("ready");
        }
        return true;
      } catch (err) {
        const { message } = extractApiError(err, "Unable to process answer.");
        setVoiceError(message);
        onErrorMessage(message);
        setVoiceState("candidate_reviewing");
        return false;
      }
    },
    [
      candidateFinalText,
      candidateInterimText,
      onErrorMessage,
      onSessionUpdate,
      sessionId,
      stopMicCapture,
    ]
  );

  const repeatQuestion = useCallback(async () => {
    const questionText = liveAiTranscript || session?.current_question;
    if (!questionText || !sessionId) return;

    const cached = cachedQuestionAudioRef.current;
    if (cached && cached.text === questionText) {
      playBlobWithProgressiveTranscript(cached.blob, cached.fullText, cached.boundaries, false);
      return;
    }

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
      speakWithBrowserFallback(questionText);
    }
  }, [
    liveAiTranscript,
    playBlobWithProgressiveTranscript,
    session?.current_question,
    sessionId,
    speakWithBrowserFallback,
  ]);

  const pauseInterviewVoice = useCallback(async () => {
    stopMicCapture();
    stopAiAudio();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "interview.pause" }));
      return true;
    }
    return false;
  }, [stopAiAudio, stopMicCapture]);

  const resumeInterviewVoice = useCallback(async () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "interview.resume" }));
      return true;
    }
    return false;
  }, []);

  const endInterviewVoice = useCallback(async () => {
    stopMicCapture();
    stopAiAudio();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "interview.end" }));
      return true;
    }
    return false;
  }, [stopAiAudio, stopMicCapture]);

  const retryTurnVoice = useCallback(async () => {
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
    speakerReady,
    browserSpeechSupported,
    voiceHealth,
    selectedSttMode,
    setSelectedSttMode,
    autoListenAfterQuestion,
    setAutoListenAfterQuestion,
    isMicMuted,
    isListening: !isMicMuted,
    audioLevel,
    silenceSeconds,
    isTabHidden,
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
    checkMediaDevices,
    toggleMic,
    startInterviewVoice,
    finishAnswer,
    repeatQuestion,
    stopAiAudio,
    pauseInterviewVoice,
    resumeInterviewVoice,
    endInterviewVoice,
    retryTurnVoice,
    toggleCamera,
  };
}
