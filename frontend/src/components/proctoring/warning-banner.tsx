"use client";

import React from "react";
import { AlertTriangle, X } from "lucide-react";

export function WarningBanner({
  warning,
  onDismiss,
}: {
  warning: { level: string; message: string } | null;
  onDismiss?: () => void;
}) {
  if (!warning) return null;

  const isHumanReview = warning.level === "human_review";
  return (
    <div
      role="alert"
      data-testid="proctoring-warning-banner"
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
        isHumanReview
          ? "border-red-500/50 bg-red-500/15 text-red-100"
          : "border-amber-500/50 bg-amber-500/10 text-amber-100"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className={`mt-0.5 h-4 w-4 shrink-0 ${
            isHumanReview ? "text-red-400" : "text-amber-400"
          }`}
          aria-hidden="true"
        />
        <span>{warning.message}</span>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss integrity notice"
          className="rounded p-0.5 text-slate-300 hover:bg-slate-800/60 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}
