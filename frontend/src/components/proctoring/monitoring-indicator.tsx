"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";

import { AudioStatus } from "@/components/proctoring/audio-status";
import { CameraPreview } from "@/components/proctoring/camera-preview";
import { FaceStatus } from "@/components/proctoring/face-status";
import { FullscreenStatus } from "@/components/proctoring/fullscreen-status";
import { WarningBanner } from "@/components/proctoring/warning-banner";
import { Badge } from "@/components/ui/badge";
import type { AudioActivityState } from "@/hooks/use-audio-monitor";
import type { FacePresenceState } from "@/hooks/use-camera-monitor";

interface MonitoringIndicatorProps {
  active: boolean;
  faceState: FacePresenceState;
  faceCount: number;
  faceConfidence: number;
  audioState: AudioActivityState;
  isFullscreen: boolean;
  onEnterFullscreen?: () => void;
}

export function ActiveProctoringStrip({
  active,
  faceState,
  faceCount,
  faceConfidence,
  audioState,
  isFullscreen,
  cameraStream,
  attachVideoElement,
  warning,
  onDismissWarning,
  onEnterFullscreen,
}: MonitoringIndicatorProps & {
  cameraStream: MediaStream | null;
  attachVideoElement: (el: HTMLVideoElement | null) => void;
  warning: { level: string; message: string } | null;
  onDismissWarning: () => void;
}) {
  if (!active) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2">
        <MonitoringIndicator
          active={active}
          faceState={faceState}
          faceCount={faceCount}
          faceConfidence={faceConfidence}
          audioState={audioState}
          isFullscreen={isFullscreen}
          onEnterFullscreen={onEnterFullscreen}
        />
        {cameraStream ? (
          <CameraPreview stream={cameraStream} attachVideoElement={attachVideoElement} />
        ) : null}
      </div>
      <WarningBanner warning={warning} onDismiss={onDismissWarning} />
    </div>
  );
}

export function MonitoringIndicator({
  active,
  faceState,
  faceCount,
  faceConfidence,
  audioState,
  isFullscreen,
  onEnterFullscreen,
}: MonitoringIndicatorProps) {
  if (!active) return null;

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-testid="proctoring-monitoring-indicator"
    >
      <Badge variant="outline" className="gap-1 border-sky-500/35 text-[11px] text-sky-300">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        Proctoring Active
      </Badge>
      <FullscreenStatus isFullscreen={isFullscreen} onEnterFullscreen={onEnterFullscreen} />
      <FaceStatus faceState={faceState} faceCount={faceCount} confidence={faceConfidence} />
      <AudioStatus activityState={audioState} />
    </div>
  );
}
