"use client";

import React from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Maximize2,
  Mic,
  RefreshCw,
  Wifi,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProctoringSession } from "@/types/proctoring";

interface PreflightCheckProps {
  session: ProctoringSession;
  cameraPermission: string;
  microphonePermission: string;
  visionStatus: string;
  audioStatus: string;
  isOnline: boolean;
  isFullscreenSupported: boolean;
  isChecking: boolean;
  onRunChecks: () => void;
}

function StatusChip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Badge
      variant={ok ? "success" : "outline"}
      className={`text-[11px] ${!ok ? "border-amber-500/40 text-amber-200" : ""}`}
    >
      {label}
    </Badge>
  );
}

export function PreflightCheck({
  session,
  cameraPermission,
  microphonePermission,
  visionStatus,
  audioStatus,
  isOnline,
  isFullscreenSupported,
  isChecking,
  onRunChecks,
}: PreflightCheckProps) {
  const cfg = session.monitoring_config || {};
  const requireCam = Boolean(cfg.require_camera);
  const requireMic = Boolean(cfg.require_microphone);
  const allowFallback = cfg.allow_browser_only_fallback !== false;

  const camBlocked =
    requireCam && !allowFallback && cameraPermission !== "granted";
  const micBlocked =
    requireMic && !allowFallback && microphonePermission !== "granted";

  return (
    <Card className="bg-card" data-testid="proctoring-preflight-check">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Pre-Flight System &amp; Sensor Check</CardTitle>
            <CardDescription>
              Policy: {session.policy.name} ({allowFallback ? "fallback allowed if sensor unavailable" : "camera & mic mandatory"}) &mdash; local MediaPipe vision checks run strictly in-browser without storing raw video.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isChecking || session.consent_status !== "accepted"}
            onClick={onRunChecks}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? "animate-spin" : ""}`} aria-hidden="true" />
            Verify Camera, Mic &amp; Browser
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Camera className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              Camera
            </span>
            <StatusChip ok={cameraPermission === "granted"} label={cameraPermission.replace(/_/g, " ")} />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Eye className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              Vision Model
            </span>
            <StatusChip
              ok={visionStatus === "ready" || visionStatus === "active"}
              label={visionStatus}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Mic className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Microphone
            </span>
            <StatusChip
              ok={microphonePermission === "granted"}
              label={`${microphonePermission.replace(/_/g, " ")} (${audioStatus})`}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Maximize2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Fullscreen API
            </span>
            <StatusChip
              ok={isFullscreenSupported}
              label={isFullscreenSupported ? "Supported" : "Unsupported"}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Wifi className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Network
            </span>
            <StatusChip ok={isOnline} label={isOnline ? "Online" : "Offline"} />
          </div>
        </div>

        {(camBlocked || micBlocked) ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>
              This assessment policy requires{" "}
              {[camBlocked ? "camera" : "", micBlocked ? "microphone" : ""]
                .filter(Boolean)
                .join(" and ")}{" "}
              permission before starting. Grant permission and retry your device check above.
            </span>
          </div>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-slate-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            {allowFallback
              ? "Ready: if camera or local vision is unavailable, browser focus and fullscreen monitoring still work without blocking."
              : "Strict hardware verification complete."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
