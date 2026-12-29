"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type {
  MonitorCapabilityStatus,
  ProctoringEventInput,
  SensorPermissionStatus,
} from "@/types/proctoring";

export type AudioActivityState =
  | "inactive"
  | "quiet"
  | "candidate_or_speech"
  | "ambient_noise"
  | "multiple_voices_suspected"
  | "disconnected"
  | "unavailable";

interface UseAudioMonitorOptions {
  enabled: boolean;
  externalStream?: MediaStream | null;
  suppressDuringAiSpeech?: boolean;
  sensitivity?: "low" | "balanced" | "strict";
  assessmentLabel?: string;
  onEmitEvent: (event: ProctoringEventInput) => void;
}

export function useAudioMonitor({
  enabled,
  externalStream = null,
  suppressDuringAiSpeech = false,
  sensitivity = "balanced",
  assessmentLabel = "assessment",
  onEmitEvent,
}: UseAudioMonitorOptions) {
  const [permission, setPermission] = useState<SensorPermissionStatus>("not_requested");
  const [monitorStatus, setMonitorStatus] = useState<MonitorCapabilityStatus>("inactive");
  const [activityState, setActivityState] = useState<AudioActivityState>("inactive");
  const [inputLevel, setInputLevel] = useState(0);
  const [speechRatio, setSpeechRatio] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ownStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onEmitRef = useRef(onEmitEvent);
  const suppressRef = useRef(suppressDuringAiSpeech);
  const multiSpeechFramesRef = useRef(0);
  const bgNoiseFramesRef = useRef(0);
  const lastEmitRef = useRef<Record<string, number>>({});

  useEffect(() => {
    onEmitRef.current = onEmitEvent;
  }, [onEmitEvent]);

  useEffect(() => {
    suppressRef.current = suppressDuringAiSpeech;
  }, [suppressDuringAiSpeech]);

  const emitDebounced = useCallback(
    (
      eventType: ProctoringEventInput["event_type"],
      cooldownMs: number,
      opts: Partial<ProctoringEventInput> = {}
    ) => {
      const now = Date.now();
      if (now - (lastEmitRef.current[eventType] ?? 0) < cooldownMs) return;
      lastEmitRef.current[eventType] = now;
      onEmitRef.current({
        event_type: eventType,
        confidence: opts.confidence ?? 0.8,
        duration_ms: opts.duration_ms ?? 0,
        verification_status: opts.verification_status ?? "uncertain",
        detection_source: "web_audio_vad",
        related_assessment_label: assessmentLabel,
        metadata: opts.metadata ?? {},
      });
    },
    [assessmentLabel]
  );

  const stopAudioMonitor = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (ownStreamRef.current) {
      ownStreamRef.current.getTracks().forEach((t) => t.stop());
      ownStreamRef.current = null;
    }
    setActivityState("inactive");
    setInputLevel(0);
    setSpeechRatio(0);
  }, []);

  const checkMicrophonePreflight = useCallback(async (): Promise<{
    permission: SensorPermissionStatus;
    monitorStatus: MonitorCapabilityStatus;
    error?: string;
  }> => {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setPermission("unavailable");
      setMonitorStatus("unavailable");
      setErrorMessage("Browser does not support microphone capture.");
      return { permission: "unavailable", monitorStatus: "unavailable" };
    }

    try {
      const stream =
        externalStream && externalStream.getAudioTracks().some((t) => t.readyState === "live")
          ? externalStream
          : await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });

      if (stream !== externalStream) {
        // Test-only probe stream is released cleanly right after verification
        stream.getTracks().forEach((t) => t.stop());
      }

      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const status: MonitorCapabilityStatus = Ctor ? "ready" : "unavailable";
      setPermission("granted");
      setMonitorStatus(status);
      setErrorMessage(null);
      return { permission: "granted", monitorStatus: status };
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone permission was denied."
          : "Microphone could not be accessed.";
      const perm: SensorPermissionStatus =
        err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "unavailable";
      setPermission(perm);
      setMonitorStatus("unavailable");
      setErrorMessage(msg);
      return { permission: perm, monitorStatus: "unavailable", error: msg };
    }
  }, [externalStream]);

  useEffect(() => {
    if (!enabled) {
      stopAudioMonitor();
      return;
    }

    let cancelled = false;

    const startMonitor = async () => {
      if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setPermission("unavailable");
        setMonitorStatus("unavailable");
        setActivityState("unavailable");
        emitDebounced("audio_monitor_unavailable", 30000, {
          confidence: 1.0,
          verification_status: "confirmed",
          metadata: { reason: "mediaDevices_unavailable" },
        });
        return;
      }

      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        setMonitorStatus("unavailable");
        setActivityState("unavailable");
        emitDebounced("audio_monitor_unavailable", 30000, {
          confidence: 1.0,
          verification_status: "confirmed",
          metadata: { reason: "AudioContext_unavailable" },
        });
        return;
      }

      try {
        let stream: MediaStream;
        if (externalStream && externalStream.getAudioTracks().some((t) => t.readyState === "live")) {
          stream = externalStream;
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          ownStreamRef.current = stream;
        }

        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState !== "live") {
          setPermission("disconnected");
          setActivityState("disconnected");
          emitDebounced("mic_disconnected", 15000, { confidence: 1.0, verification_status: "confirmed" });
          return;
        }

        track.onended = () => {
          setPermission("disconnected");
          setActivityState("disconnected");
          emitDebounced("mic_disconnected", 15000, { confidence: 1.0, verification_status: "confirmed" });
        };

        setPermission("granted");
        setMonitorStatus("active");
        setActivityState("quiet");
        setErrorMessage(null);

        const ctx = new Ctor();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.6;
        src.connect(analyser);

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const timeData = new Float32Array(analyser.fftSize);
        const sampleRate = ctx.sampleRate || 48000;
        const binHz = sampleRate / analyser.fftSize;

        const speechFramesThreshold = sensitivity === "strict" ? 6 : sensitivity === "low" ? 12 : 9;

        intervalRef.current = setInterval(() => {
          if (cancelled || track.readyState !== "live") return;
          analyser.getByteFrequencyData(freqData);
          analyser.getFloatTimeDomainData(timeData);

          let sumSq = 0;
          for (let i = 0; i < timeData.length; i += 1) {
            sumSq += timeData[i] * timeData[i];
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const normLevel = Number(Math.min(1, rms * 4.0).toFixed(3));
          setInputLevel(normLevel);

          // Band split: low rumble (<250Hz fan/AC), speech band (300..3400Hz), high transient (>4000Hz)
          let lowEnergy = 0;
          let speechEnergy = 0;
          let highEnergy = 0;
          for (let b = 0; b < freqData.length; b += 1) {
            const hz = b * binHz;
            const v = freqData[b];
            if (hz < 250) lowEnergy += v;
            else if (hz <= 3400) speechEnergy += v;
            else if (hz >= 4000) highEnergy += v;
          }
          const total = lowEnergy + speechEnergy + highEnergy + 1;
          const sRatio = Number((speechEnergy / total).toFixed(2));
          const lowRatio = lowEnergy / total;
          setSpeechRatio(sRatio);

          if (suppressRef.current) {
            // Do not falsely attribute AI interviewer speaker playback as external speech
            setActivityState("quiet");
            multiSpeechFramesRef.current = 0;
            return;
          }

          // Steady low-band rumble or high-transient typing without strong voice-band ratio -> ambient noise
          if (rms > 0.045 && (lowRatio > 0.45 || sRatio < 0.42)) {
            bgNoiseFramesRef.current += 1;
            multiSpeechFramesRef.current = 0;
            setActivityState("ambient_noise");
            if (bgNoiseFramesRef.current >= 10) {
              bgNoiseFramesRef.current = 0;
              emitDebounced("excessive_background_noise", 20000, {
                confidence: 0.75,
                duration_ms: 5000,
                verification_status: "uncertain",
                metadata: { rms: Number(rms.toFixed(4)), speech_band_ratio: sRatio },
              });
            }
          } else if (rms > 0.035 && sRatio >= 0.5) {
            bgNoiseFramesRef.current = 0;
            setActivityState("candidate_or_speech");
            // Sustained dense speech energy in non-voice or paused contexts may indicate ambient voices
            if (rms > 0.09 && sRatio >= 0.65) {
              multiSpeechFramesRef.current += 1;
              if (multiSpeechFramesRef.current >= speechFramesThreshold) {
                setActivityState("multiple_voices_suspected");
                emitDebounced("background_speech_indicator", 18000, {
                  confidence: 0.62,
                  duration_ms: speechFramesThreshold * 500,
                  verification_status: "uncertain",
                  metadata: { speech_band_ratio: sRatio, rms: Number(rms.toFixed(4)) },
                });
                multiSpeechFramesRef.current = 0;
              }
            } else {
              multiSpeechFramesRef.current = Math.max(0, multiSpeechFramesRef.current - 1);
            }
          } else {
            multiSpeechFramesRef.current = 0;
            bgNoiseFramesRef.current = 0;
            setActivityState("quiet");
          }
        }, 500);
      } catch (err) {
        const perm: SensorPermissionStatus =
          err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "unavailable";
        setPermission(perm);
        setMonitorStatus("unavailable");
        setActivityState("unavailable");
        emitDebounced("audio_monitor_unavailable", 30000, {
          confidence: 1.0,
          verification_status: "confirmed",
          metadata: { reason: perm },
        });
      }
    };

    void startMonitor();

    return () => {
      cancelled = true;
      stopAudioMonitor();
    };
  }, [emitDebounced, enabled, externalStream, sensitivity, stopAudioMonitor]);

  return {
    permission,
    monitorStatus,
    activityState,
    inputLevel,
    speechRatio,
    errorMessage,
    checkMicrophonePreflight,
    stopAudioMonitor,
  };
}
