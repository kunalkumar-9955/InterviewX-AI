"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { refreshAccessToken } from "@/lib/api-client";
import { exitInterviewFullscreen, requestInterviewFullscreen } from "@/lib/interview-media";
import { getAccessToken } from "@/lib/token-store";
import { useAudioMonitor } from "@/hooks/use-audio-monitor";
import { useBrowserMonitor } from "@/hooks/use-browser-monitor";
import { useCameraMonitor } from "@/hooks/use-camera-monitor";
import {
  proctoringService,
  resolveProctoringWebSocketUrl,
} from "@/services/proctoring.service";
import type {
  ProctoringAssessmentType,
  ProctoringEventInput,
  ProctoringSession,
} from "@/types/proctoring";

function newClientEventId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

interface UseProctoringOptions {
  assessmentType: ProctoringAssessmentType;
  interviewSessionId?: string | null;
  placementRoundId?: string | null;
  policyCode?: string;
  enableCamera?: boolean;
  enableAudio?: boolean;
  externalAudioStream?: MediaStream | null;
  suppressAudioDuringAiSpeech?: boolean;
  blockContextMenuAndCopy?: boolean;
  onSessionUpdate?: (session: ProctoringSession) => void;
}

export function useProctoring({
  assessmentType,
  interviewSessionId = null,
  placementRoundId = null,
  policyCode,
  enableCamera = false,
  enableAudio = false,
  externalAudioStream = null,
  suppressAudioDuringAiSpeech = false,
  blockContextMenuAndCopy = false,
  onSessionUpdate,
}: UseProctoringOptions) {
  const [session, setSession] = useState<ProctoringSession | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeWarning, setActiveWarning] = useState<{
    level: string;
    message: string;
  } | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false
  );

  const wsRef = useRef<WebSocket | null>(null);
  const wsAuthedRef = useRef(false);
  const pendingQueueRef = useRef<ProctoringEventInput[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<ProctoringSession | null>(null);
  const onUpdateRef = useRef(onSessionUpdate);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    onUpdateRef.current = onSessionUpdate;
  }, [onSessionUpdate]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const isMonitoringActive =
    session?.status === "active" && session?.consent_status === "accepted";

  const applyIngestFeedback = useCallback((res: {
    risk_score?: number;
    risk_level?: ProctoringSession["risk_level"];
    review_status?: ProctoringSession["review_status"];
    session_status?: ProctoringSession["status"];
    warning_triggered?: boolean;
    warning_level?: string;
    warning_message?: string;
  }) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        risk_score: res.risk_score ?? prev.risk_score,
        risk_level: res.risk_level ?? prev.risk_level,
        review_status: res.review_status ?? prev.review_status,
        status: res.session_status ?? prev.status,
      };
    });
    if (res.warning_triggered && res.warning_message) {
      setActiveWarning({
        level: res.warning_level || "gentle",
        message: res.warning_message,
      });
    }
  }, []);

  const flushEvents = useCallback(async () => {
    const cur = sessionRef.current;
    if (!cur || cur.consent_status !== "accepted" || pendingQueueRef.current.length === 0) {
      return;
    }
    const batch = pendingQueueRef.current.splice(0, 20);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && wsAuthedRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: "proctoring.events", events: batch }));
        return;
      } catch {
        // Fallback to REST ingestion cleanly
      }
    }

    try {
      const res = await proctoringService.ingestEvents(cur.id, batch);
      applyIngestFeedback(res);
    } catch {
      // Do not crash candidate workflow on transient network error
    }
  }, [applyIngestFeedback]);

  const queueEvent = useCallback(
    (ev: ProctoringEventInput) => {
      const cur = sessionRef.current;
      if (!cur || cur.status !== "active" || cur.consent_status !== "accepted") {
        return;
      }
      const enriched: ProctoringEventInput = {
        ...ev,
        occurred_at: ev.occurred_at || new Date().toISOString(),
        client_event_id: ev.client_event_id || newClientEventId("prc"),
      };
      pendingQueueRef.current.push(enriched);

      if (pendingQueueRef.current.length >= 3) {
        void flushEvents();
        return;
      }
      if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(() => {
          flushTimerRef.current = null;
          void flushEvents();
        }, 600);
      }
    },
    [flushEvents]
  );

  // Connect optional proctoring WebSocket once monitoring activates
  useEffect(() => {
    const sid = session?.id;
    const status = session?.status;
    if (!sid || status !== "active" || typeof WebSocket === "undefined") {
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;

    const connectWs = async () => {
      let token = getAccessToken();
      if (!token) token = await refreshAccessToken();
      if (!token || cancelled) return;

      ws = new WebSocket(resolveProctoringWebSocketUrl(sid));
      wsRef.current = ws;

      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: "auth", token }));
      };
      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data);
          if (data.type === "proctoring.authenticated") {
            wsAuthedRef.current = true;
            setWsConnected(true);
            void flushEvents();
          } else if (data.type === "proctoring.ack") {
            applyIngestFeedback(data);
          }
        } catch {
          // ignore malformed messages
        }
      };
      ws.onclose = () => {
        wsAuthedRef.current = false;
        setWsConnected(false);
      };
    };

    void connectWs();

    return () => {
      cancelled = true;
      wsAuthedRef.current = false;
      setWsConnected(false);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
      wsRef.current = null;
    };
  }, [applyIngestFeedback, flushEvents, session?.id, session?.status]);

  useBrowserMonitor({
    enabled: Boolean(isMonitoringActive),
    sessionKey: session?.id ?? null,
    assessmentLabel: assessmentType,
    blockContextMenuAndCopy,
    onEmitEvent: queueEvent,
    onFullscreenStateChange: setIsFullscreen,
  });

  const sensitivity = session?.policy?.sensitivity ?? "balanced";

  const camera = useCameraMonitor({
    enabled: Boolean(isMonitoringActive && enableCamera),
    sensitivity,
    assessmentLabel: assessmentType,
    onEmitEvent: queueEvent,
  });

  const audio = useAudioMonitor({
    enabled: Boolean(isMonitoringActive && enableAudio),
    externalStream: externalAudioStream,
    suppressDuringAiSpeech: suppressAudioDuringAiSpeech,
    sensitivity,
    assessmentLabel: assessmentType,
    onEmitEvent: queueEvent,
  });

  const initializeSession = useCallback(
    async (overridePolicyCode?: string) => {
      setIsInitializing(true);
      setErrorMessage(null);
      try {
        const created = await proctoringService.createOrGetSession({
          assessment_type: assessmentType,
          interview_session_id: interviewSessionId,
          placement_round_id: placementRoundId,
          policy_code: overridePolicyCode || policyCode || "standard-integrity",
          browser_capabilities: {
            fullscreen_supported:
              typeof document !== "undefined" &&
              typeof document.documentElement?.requestFullscreen === "function",
            visibility_supported:
              typeof document !== "undefined" && "hidden" in document,
            media_devices_supported:
              typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
          },
        });
        setSession(created);
        onUpdateRef.current?.(created);
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to initialize proctoring.";
        setErrorMessage(msg);
        return null;
      } finally {
        setIsInitializing(false);
      }
    },
    [assessmentType, interviewSessionId, placementRoundId, policyCode]
  );

  const submitConsent = useCallback(
    async (accepted: boolean) => {
      const cur = sessionRef.current;
      if (!cur) return null;
      setErrorMessage(null);
      try {
        const updated = await proctoringService.submitConsent(cur.id, accepted);
        setSession(updated);
        onUpdateRef.current?.(updated);
        return updated;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to submit consent.";
        setErrorMessage(msg);
        return null;
      }
    },
    []
  );

  const runPreflightChecks = useCallback(async () => {
    const cur = sessionRef.current;
    if (!cur) return null;
    setErrorMessage(null);

    let camPerm = cur.camera_permission;
    let visionStat = cur.vision_model_status;
    if (enableCamera || cur.policy.require_camera) {
      const camRes = await camera.checkCameraPreflight();
      camPerm = camRes.permission;
      visionStat = camRes.visionStatus;
    }

    let micPerm = cur.microphone_permission;
    let audioStat = cur.audio_monitor_status;
    if (enableAudio || cur.policy.require_microphone) {
      const micRes = await audio.checkMicrophonePreflight();
      micPerm = micRes.permission;
      audioStat = micRes.monitorStatus;
    }

    const updated = await proctoringService.updatePreflight(cur.id, {
      camera_permission: camPerm,
      microphone_permission: micPerm,
      vision_model_status: visionStat,
      audio_monitor_status: audioStat,
      fullscreen_status: isFullscreen ? "entered" : "unknown",
      start_monitoring: false,
    });
    setSession(updated);
    onUpdateRef.current?.(updated);
    return updated;
  }, [audio, camera, enableAudio, enableCamera, isFullscreen]);

  const startMonitoring = useCallback(
    async (requestFullscreenNow = true) => {
      const cur = sessionRef.current;
      if (!cur) return null;
      setErrorMessage(null);

      let fsStatus = cur.fullscreen_status;
      if (requestFullscreenNow) {
        const fsRes = await requestInterviewFullscreen();
        setIsFullscreen(fsRes.ok);
        fsStatus = fsRes.ok ? "entered" : "denied";
      }

      try {
        const started = await proctoringService.updatePreflight(cur.id, {
          camera_permission:
            camera.permission !== "not_requested" ? camera.permission : cur.camera_permission,
          microphone_permission:
            audio.permission !== "not_requested" ? audio.permission : cur.microphone_permission,
          vision_model_status:
            camera.visionStatus !== "inactive" ? camera.visionStatus : cur.vision_model_status,
          audio_monitor_status:
            audio.monitorStatus !== "inactive" ? audio.monitorStatus : cur.audio_monitor_status,
          fullscreen_status: fsStatus,
          start_monitoring: true,
        });
        setSession(started);
        onUpdateRef.current?.(started);
        return started;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to start proctoring session.";
        setErrorMessage(msg);
        return null;
      }
    },
    [audio.monitorStatus, audio.permission, camera.permission, camera.visionStatus]
  );

  const completeMonitoring = useCallback(async () => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    await flushEvents();
    camera.stopCameraMonitor();
    audio.stopAudioMonitor();
    await exitInterviewFullscreen();
    setIsFullscreen(false);

    const cur = sessionRef.current;
    if (!cur) return null;
    try {
      const completed = await proctoringService.completeSession(cur.id);
      setSession(completed);
      onUpdateRef.current?.(completed);
      return completed;
    } catch {
      return cur;
    }
  }, [audio, camera, flushEvents]);

  return {
    session,
    setSession,
    isInitializing,
    errorMessage,
    activeWarning,
    dismissWarning: () => setActiveWarning(null),
    wsConnected,
    isOnline,
    isFullscreen,
    camera,
    audio,
    initializeSession,
    submitConsent,
    runPreflightChecks,
    startMonitoring,
    completeMonitoring,
    emitCustomEvent: queueEvent,
  };
}
