"use client";

import React from "react";
import { Mic, MicOff, Volume2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { AudioActivityState } from "@/hooks/use-audio-monitor";

export function AudioStatus({ activityState }: { activityState: AudioActivityState }) {
  if (activityState === "inactive") return null;

  const isWarn = activityState === "multiple_voices_suspected";
  const isTech = activityState === "disconnected" || activityState === "unavailable";

  return (
    <Badge
      variant={activityState === "quiet" || activityState === "candidate_or_speech" ? "secondary" : "outline"}
      className={`gap-1 text-[11px] ${
        isWarn
          ? "border-amber-500/50 text-amber-200"
          : isTech
            ? "border-slate-700 text-slate-400"
            : ""
      }`}
      data-testid="proctoring-audio-status"
    >
      {isTech ? (
        <MicOff className="h-3 w-3" aria-hidden="true" />
      ) : activityState === "ambient_noise" ? (
        <Volume2 className="h-3 w-3" aria-hidden="true" />
      ) : (
        <Mic className="h-3 w-3" aria-hidden="true" />
      )}
      {activityState === "quiet"
        ? "Audio Quiet"
        : activityState === "candidate_or_speech"
          ? "Audio Speech"
          : activityState === "ambient_noise"
            ? "Ambient Noise"
            : activityState === "multiple_voices_suspected"
              ? "Background Speech Indicator"
              : activityState === "disconnected"
                ? "Mic Disconnected"
                : "Audio Monitor Unavailable"}
    </Badge>
  );
}
