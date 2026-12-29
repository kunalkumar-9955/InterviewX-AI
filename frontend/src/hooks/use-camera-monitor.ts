"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type {
  MonitorCapabilityStatus,
  ProctoringEventInput,
  SensorPermissionStatus,
} from "@/types/proctoring";

export type FacePresenceState =
  | "inactive"
  | "present"
  | "absent"
  | "multiple_faces"
  | "looking_away"
  | "unavailable"
  | "disconnected";

interface UseCameraMonitorOptions {
  enabled: boolean;
  sensitivity?: "low" | "balanced" | "strict";
  assessmentLabel?: string;
  onEmitEvent: (event: ProctoringEventInput) => void;
}

const DEFAULT_MODEL_URL =
  process.env.NEXT_PUBLIC_MEDIAPIPE_FACE_LANDMARKER_MODEL ||
  "/mediapipe/models/face_landmarker.task";
const DEFAULT_WASM_PATH = "/mediapipe/wasm";
const PROCESS_INTERVAL_MS = 1200;

interface FaceLandmarkerLike {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number
  ) => {
    faceLandmarks?: Array<Array<{ x: number; y: number; z?: number }>>;
    facialTransformationMatrixes?: Array<{ data?: ArrayLike<number> }>;
  };
  close: () => void;
}

export function useCameraMonitor({
  enabled,
  sensitivity = "balanced",
  assessmentLabel = "assessment",
  onEmitEvent,
}: UseCameraMonitorOptions) {
  const [permission, setPermission] = useState<SensorPermissionStatus>("not_requested");
  const [visionStatus, setVisionStatus] = useState<MonitorCapabilityStatus>("inactive");
  const [faceState, setFaceState] = useState<FacePresenceState>("inactive");
  const [faceCount, setFaceCount] = useState<number>(0);
  const [confidence, setConfidence] = useState<number>(0);
  const [gazeNotice, setGazeNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarkerLike | null>(null);
  const loopTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const absentSinceRef = useRef<number | null>(null);
  const awaySinceRef = useRef<number | null>(null);
  const lastEmitRef = useRef<Record<string, number>>({});
  const onEmitRef = useRef(onEmitEvent);

  useEffect(() => {
    onEmitRef.current = onEmitEvent;
  }, [onEmitEvent]);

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
        confidence: opts.confidence ?? 0.85,
        duration_ms: opts.duration_ms ?? 0,
        verification_status: opts.verification_status ?? "confirmed",
        detection_source: "mediapipe_face_landmarker",
        related_assessment_label: assessmentLabel,
        metadata: opts.metadata ?? {},
      });
    },
    [assessmentLabel]
  );

  const stopCameraMonitor = useCallback(() => {
    if (loopTimerRef.current) {
      clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (landmarkerRef.current) {
      try {
        landmarkerRef.current.close();
      } catch {
        // ignore close errors
      }
      landmarkerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraStream(null);
    setFaceState("inactive");
    setFaceCount(0);
    setConfidence(0);
    setGazeNotice(null);
    absentSinceRef.current = null;
    awaySinceRef.current = null;
  }, []);

  const loadLocalFaceLandmarker = useCallback(async (): Promise<{
    instance: FaceLandmarkerLike | null;
    status: MonitorCapabilityStatus;
    reason?: string;
  }> => {
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const filesetResolver = await vision.FilesetResolver.forVisionTasks(DEFAULT_WASM_PATH);
      const landmarker = await vision.FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: DEFAULT_MODEL_URL,
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numFaces: 3,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: true,
      });
      return {
        instance: landmarker as unknown as FaceLandmarkerLike,
        status: "ready",
      };
    } catch {
      // Fallback attempt with CPU delegate when WebGL/GPU unavailable
      try {
        const vision = await import("@mediapipe/tasks-vision");
        const filesetResolver = await vision.FilesetResolver.forVisionTasks(DEFAULT_WASM_PATH);
        const landmarker = await vision.FaceLandmarker.createFromOptions(filesetResolver, {
          baseOptions: {
            modelAssetPath: DEFAULT_MODEL_URL,
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numFaces: 3,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: true,
        });
        return {
          instance: landmarker as unknown as FaceLandmarkerLike,
          status: "ready",
        };
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Local vision model could not be initialized.";
        return { instance: null, status: "unavailable", reason: msg };
      }
    }
  }, []);

  const checkCameraPreflight = useCallback(async (): Promise<{
    permission: SensorPermissionStatus;
    visionStatus: MonitorCapabilityStatus;
    error?: string;
  }> => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setPermission("unavailable");
      setVisionStatus("unavailable");
      setErrorMessage("Camera API is unavailable in this browser.");
      return { permission: "unavailable", visionStatus: "unavailable" };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      });
      stream.getTracks().forEach((t) => t.stop());
      setPermission("granted");

      const modelRes = await loadLocalFaceLandmarker();
      if (modelRes.instance) {
        modelRes.instance.close();
      }
      setVisionStatus(modelRes.status);
      setErrorMessage(modelRes.reason ?? null);
      return { permission: "granted", visionStatus: modelRes.status, error: modelRes.reason };
    } catch (err) {
      const perm: SensorPermissionStatus =
        err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "unavailable";
      const msg =
        perm === "denied"
          ? "Camera permission was denied."
          : "No working camera device could be accessed.";
      setPermission(perm);
      setVisionStatus("unavailable");
      setErrorMessage(msg);
      return { permission: perm, visionStatus: "unavailable", error: msg };
    }
  }, [loadLocalFaceLandmarker]);

  const attachVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
    if (el && streamRef.current) {
      el.srcObject = streamRef.current;
      void el.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      stopCameraMonitor();
      return;
    }

    let cancelled = false;
    const sustainedAbsentMs = sensitivity === "strict" ? 2800 : sensitivity === "low" ? 6000 : 4000;
    const sustainedAwayMs = sensitivity === "strict" ? 3500 : sensitivity === "low" ? 7000 : 4800;

    const startCameraAndVision = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setPermission("unavailable");
        setVisionStatus("unavailable");
        setFaceState("unavailable");
        emitDebounced("vision_unavailable", 30000, {
          confidence: 1.0,
          verification_status: "confirmed",
          metadata: { reason: "getUserMedia_unavailable" },
        });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setCameraStream(stream);
        setPermission("granted");

        const videoTrack = stream.getVideoTracks()[0];
        if (!videoTrack || videoTrack.readyState !== "live") {
          setPermission("disconnected");
          setFaceState("disconnected");
          emitDebounced("camera_disconnected", 15000, { confidence: 1.0, verification_status: "confirmed" });
          return;
        }
        videoTrack.onended = () => {
          setPermission("disconnected");
          setFaceState("disconnected");
          emitDebounced("camera_disconnected", 15000, { confidence: 1.0, verification_status: "confirmed" });
        };

        if (videoElRef.current) {
          videoElRef.current.srcObject = stream;
          void videoElRef.current.play().catch(() => {});
        }

        const modelRes = await loadLocalFaceLandmarker();
        if (cancelled) {
          modelRes.instance?.close();
          return;
        }
        if (!modelRes.instance) {
          setVisionStatus("unavailable");
          setFaceState("unavailable");
          setErrorMessage(modelRes.reason || "Local vision detection unavailable.");
          emitDebounced("vision_unavailable", 30000, {
            confidence: 1.0,
            verification_status: "confirmed",
            metadata: { reason: modelRes.reason || "model_load_failed" },
          });
          return;
        }

        landmarkerRef.current = modelRes.instance;
        setVisionStatus("active");
        setErrorMessage(null);

        loopTimerRef.current = setInterval(() => {
          if (cancelled || !landmarkerRef.current) return;
          const v = videoElRef.current;
          if (!v || v.readyState < 2 || v.videoWidth === 0) return;

          try {
            const res = landmarkerRef.current.detectForVideo(v, performance.now());
            const faces = res.faceLandmarks ?? [];
            const count = faces.length;
            setFaceCount(count);

            if (count === 0) {
              setConfidence(0);
              setGazeNotice(null);
              awaySinceRef.current = null;
              setFaceState("absent");
              if (absentSinceRef.current === null) {
                absentSinceRef.current = Date.now();
              } else {
                const elapsed = Date.now() - absentSinceRef.current;
                if (elapsed >= sustainedAbsentMs) {
                  emitDebounced("face_absent", 15000, {
                    confidence: 0.85,
                    duration_ms: elapsed,
                    verification_status: "confirmed",
                    metadata: { face_count: 0 },
                  });
                }
              }
              return;
            }

            absentSinceRef.current = null;

            if (count > 1) {
              setConfidence(0.9);
              setFaceState("multiple_faces");
              setGazeNotice("Multiple faces detected in frame");
              emitDebounced("multiple_faces", 15000, {
                confidence: 0.9,
                duration_ms: PROCESS_INTERVAL_MS,
                verification_status: "confirmed",
                metadata: { face_count: count },
              });
              return;
            }

            // Single face: inspect conservative head orientation from nose & ear landmarks (1, 234, 454)
            const lm = faces[0];
            const nose = lm[1];
            const leftCheek = lm[234];
            const rightCheek = lm[454];
            setConfidence(0.92);

            let yawOffsetRatio = 0;
            if (nose && leftCheek && rightCheek) {
              const span = Math.max(0.05, Math.abs(rightCheek.x - leftCheek.x));
              const midX = (leftCheek.x + rightCheek.x) / 2;
              yawOffsetRatio = Math.abs(nose.x - midX) / span;
            }

            // Conservative threshold: only sustained large head turn counts as offscreen attention
            if (yawOffsetRatio > 0.34) {
              setFaceState("looking_away");
              setGazeNotice("Sustained off-screen orientation observed");
              if (awaySinceRef.current === null) {
                awaySinceRef.current = Date.now();
              } else {
                const elapsed = Date.now() - awaySinceRef.current;
                if (elapsed >= sustainedAwayMs) {
                  emitDebounced("head_pose_away", 16000, {
                    confidence: 0.68,
                    duration_ms: elapsed,
                    verification_status: "uncertain",
                    metadata: { yaw_ratio: Number(yawOffsetRatio.toFixed(2)) },
                  });
                }
              }
            } else {
              awaySinceRef.current = null;
              setFaceState("present");
              setGazeNotice(null);
            }
          } catch {
            setVisionStatus("unavailable");
            setFaceState("unavailable");
          }
        }, PROCESS_INTERVAL_MS);
      } catch (err) {
        const perm: SensorPermissionStatus =
          err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "unavailable";
        const msg =
          perm === "denied"
            ? "Camera access denied."
            : "Camera device unavailable during session.";
        setPermission(perm);
        setVisionStatus("unavailable");
        setFaceState("unavailable");
        setErrorMessage(msg);
        emitDebounced("vision_unavailable", 30000, {
          confidence: 1.0,
          verification_status: "confirmed",
          metadata: { reason: perm },
        });
      }
    };

    void startCameraAndVision();

    return () => {
      cancelled = true;
      stopCameraMonitor();
    };
  }, [emitDebounced, enabled, loadLocalFaceLandmarker, sensitivity, stopCameraMonitor]);

  return {
    permission,
    visionStatus,
    faceState,
    faceCount,
    confidence,
    gazeNotice,
    errorMessage,
    cameraStream,
    attachVideoElement,
    checkCameraPreflight,
    stopCameraMonitor,
  };
}
