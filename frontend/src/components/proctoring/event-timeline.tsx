"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Wrench } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { ProctoringEvent } from "@/types/proctoring";

function formatEventTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function EventTimeline({
  events,
  emptyLabel = "No integrity or technical events were recorded.",
}: {
  events: ProctoringEvent[];
  emptyLabel?: string;
}) {
  if (events.length === 0) {
    return (
      <p className="inline-flex items-center gap-2 text-xs text-slate-400" data-testid="proctoring-event-timeline-empty">
        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        {emptyLabel}
      </p>
    );
  }

  return (
    <div className="space-y-2" data-testid="proctoring-event-timeline">
      {events.map((ev) => {
        const isTech = ev.classification === "technical_issue";
        const isInfo = ev.classification === "informational" || ev.classification === "lifecycle";
        return (
          <div
            key={ev.id}
            className="flex flex-col gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {isTech ? (
                  <Wrench className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                ) : isInfo ? (
                  <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                )}
                <span className="font-semibold capitalize text-slate-100">
                  {ev.event_type.replace(/_/g, " ")}
                </span>
                <Badge variant="outline" className="text-[10px] capitalize">
                  {ev.category}
                </Badge>
                <Badge
                  variant={isTech ? "secondary" : ev.severity === "high" ? "destructive" : "outline"}
                  className="text-[10px] capitalize"
                >
                  {isTech ? "Technical Issue (0 penalty)" : ev.severity}
                </Badge>
                {ev.review_state !== "unreviewed" ? (
                  <Badge variant="secondary" className="text-[10px] capitalize">
                    Reviewed: {ev.review_state}
                  </Badge>
                ) : null}
              </div>
              <p className="text-[11px] text-slate-400">
                Source: {ev.detection_source} &bull; Confidence: {Math.round(ev.confidence * 100)}%
                {ev.duration_ms > 0 ? ` • Duration: ${(ev.duration_ms / 1000).toFixed(1)}s` : ""}
                {ev.verification_status !== "confirmed" ? ` • ${ev.verification_status}` : ""}
              </p>
            </div>

            <span className="shrink-0 font-mono text-[11px] text-slate-400">
              {formatEventTime(ev.occurred_at)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
