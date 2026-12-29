"use client";

import React from "react";
import { Eye, Users, VideoOff } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { FacePresenceState } from "@/hooks/use-camera-monitor";

export function FaceStatus({
  faceState,
  faceCount,
  confidence,
}: {
  faceState: FacePresenceState;
  faceCount: number;
  confidence: number;
}) {
  if (faceState === "inactive") return null;

  const isAlert =
    faceState === "absent" ||
    faceState === "multiple_faces" ||
    faceState === "looking_away";
  const isTech = faceState === "unavailable" || faceState === "disconnected";

  return (
    <Badge
      variant={faceState === "present" ? "success" : "outline"}
      className={`gap-1 text-[11px] ${
        isAlert
          ? "border-amber-500/50 text-amber-200"
          : isTech
            ? "border-slate-700 text-slate-400"
            : ""
      }`}
      data-testid="proctoring-face-status"
    >
      {faceState === "multiple_faces" ? (
        <Users className="h-3 w-3" aria-hidden="true" />
      ) : isTech ? (
        <VideoOff className="h-3 w-3" aria-hidden="true" />
      ) : (
        <Eye className="h-3 w-3" aria-hidden="true" />
      )}
      {faceState === "present"
        ? `Face Present (${Math.round(confidence * 100)}%)`
        : faceState === "multiple_faces"
          ? `Multiple Faces (${faceCount})`
          : faceState === "absent"
            ? "Face Not Detected"
            : faceState === "looking_away"
              ? "Off-Screen Attention"
              : faceState === "disconnected"
                ? "Camera Disconnected"
                : "Vision Unavailable"}
    </Badge>
  );
}
