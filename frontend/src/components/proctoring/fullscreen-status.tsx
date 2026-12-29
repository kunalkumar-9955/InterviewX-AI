"use client";

import React from "react";
import { Maximize2, Minimize2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function FullscreenStatus({
  isFullscreen,
  onEnterFullscreen,
}: {
  isFullscreen: boolean;
  onEnterFullscreen?: () => void;
}) {
  return (
    <div className="inline-flex items-center gap-1.5" data-testid="proctoring-fullscreen-status">
      <Badge
        variant="outline"
        className={`gap-1 text-[11px] ${
          isFullscreen
            ? "border-emerald-500/30 text-emerald-300"
            : "border-amber-500/40 text-amber-200"
        }`}
      >
        {isFullscreen ? (
          <Maximize2 className="h-3 w-3" aria-hidden="true" />
        ) : (
          <Minimize2 className="h-3 w-3" aria-hidden="true" />
        )}
        {isFullscreen ? "Fullscreen Locked" : "Not Fullscreen"}
      </Badge>
      {!isFullscreen && onEnterFullscreen ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onEnterFullscreen}
          className="h-7 px-2 text-[11px]"
        >
          Re-enter Fullscreen
        </Button>
      ) : null}
    </div>
  );
}
