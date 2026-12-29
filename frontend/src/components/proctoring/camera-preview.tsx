"use client";

import React, { useEffect, useRef } from "react";
import { Video, VideoOff } from "lucide-react";

interface CameraPreviewProps {
  stream: MediaStream | null;
  attachVideoElement: (el: HTMLVideoElement | null) => void;
  compact?: boolean;
}

export function CameraPreview({
  stream,
  attachVideoElement,
  compact = true,
}: CameraPreviewProps) {
  const localRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (localRef.current) {
      attachVideoElement(localRef.current);
      if (stream) {
        localRef.current.srcObject = stream;
        void localRef.current.play().catch(() => {});
      }
    }
    return () => {
      attachVideoElement(null);
    };
  }, [attachVideoElement, stream]);

  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-slate-800 bg-slate-950 ${
        compact ? "h-20 w-28" : "h-36 w-52"
      }`}
      data-testid="proctoring-camera-preview"
    >
      {stream ? (
        <video
          ref={localRef}
          muted
          playsInline
          autoPlay
          aria-label="Local proctoring camera preview (not recorded)"
          className="h-full w-full object-cover scale-x-[-1]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[10px] text-slate-500">
          <VideoOff className="h-4 w-4" aria-hidden="true" />
          <span>No camera</span>
        </div>
      )}
      <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[9px] text-slate-300">
        <Video className="h-2.5 w-2.5 text-sky-400" aria-hidden="true" />
        Local
      </span>
    </div>
  );
}
