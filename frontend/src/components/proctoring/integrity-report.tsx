"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Info, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AppealForm } from "@/components/proctoring/appeal-form";
import { EventTimeline } from "@/components/proctoring/event-timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { proctoringService } from "@/services/proctoring.service";
import type { ProctoringSummaryPayload } from "@/types/proctoring";

export function IntegrityReport({ proctoringSessionId }: { proctoringSessionId: string }) {
  const [summary, setSummary] = useState<ProctoringSummaryPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmittingAppeal, setIsSubmittingAppeal] = useState(false);
  const [isPurging, setIsPurging] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await proctoringService.getSummary(proctoringSessionId);
      setSummary(data);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load integrity summary.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [proctoringSessionId]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  async function handleAppealSubmit(payload: {
    reason_category:
      | "technical_issue"
      | "environment_noise"
      | "accessibility_need"
      | "false_positive"
      | "other";
    explanation: string;
    related_event_id?: string | null;
  }) {
    setIsSubmittingAppeal(true);
    try {
      await proctoringService.submitAppeal(proctoringSessionId, payload);
      await loadSummary();
      toast.success("Appeal submitted for human review.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to submit appeal.");
      toast.error(message);
      throw new Error(message);
    } finally {
      setIsSubmittingAppeal(false);
    }
  }

  async function handlePurgeTelemetry() {
    setIsPurging(true);
    try {
      await proctoringService.purgeSessionTelemetry(proctoringSessionId);
      await loadSummary();
      toast.success("Variable session telemetry metadata purged.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to purge session metadata.");
      toast.error(message);
    } finally {
      setIsPurging(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
        Loading integrity summary...
      </div>
    );
  }

  if (loadError || !summary) {
    return (
      <div
        role="alert"
        className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
        <span>{loadError || "Integrity summary unavailable."}</span>
      </div>
    );
  }

  const { session, events, disclaimer } = summary;
  const canDeleteTelemetry =
    session.status === "completed" &&
    !session.retention_purged_at &&
    session.review_status !== "pending_review" &&
    session.review_status !== "under_review";

  return (
    <div className="space-y-4" data-testid="proctoring-integrity-report">
      <Card className="border-slate-800/90 bg-slate-900/75">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-sky-400" aria-hidden="true" />
              <CardTitle className="text-base">Assessment Integrity Summary</CardTitle>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="capitalize">
                Risk: {session.risk_level.replace(/_/g, " ")} ({session.risk_score}/100)
              </Badge>
              <Badge
                variant={session.review_status === "cleared" ? "success" : "secondary"}
                className="capitalize"
                data-testid="proctoring-review-status-badge"
              >
                Review: {session.review_status.replace(/_/g, " ")}
              </Badge>
            </div>
          </div>
          <CardDescription>
            {session.risk_explanation?.explanation ||
              "Summary of recorded browser, local camera, and local audio indicators."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-slate-400">Behavioral Indicators</p>
              <p className="mt-1 text-lg font-bold text-slate-100">
                {session.behavioral_event_count}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-slate-400">Technical Events (0 Penalty)</p>
              <p className="mt-1 text-lg font-bold text-sky-300">
                {session.technical_issue_count}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-slate-400">Data Retention</p>
              <p className="mt-1 font-medium text-slate-200">
                {session.retention_purged_at
                  ? "Metadata purged"
                  : `${session.retention_policy_days} days • No raw video/audio`}
              </p>
            </div>
          </div>

          {session.candidate_review?.candidate_summary_note ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-slate-200">
              <p className="font-semibold text-emerald-300">Reviewer Outcome Note</p>
              <p className="mt-1">{session.candidate_review.candidate_summary_note}</p>
            </div>
          ) : null}

          <div
            role="note"
            className="flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 text-slate-300"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
            <span>{disclaimer}</span>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-200">
              Recorded Event Timeline ({events.length})
            </h3>
            <EventTimeline events={events} />
          </div>

          {session.appeals.length > 0 ? (
            <div className="space-y-2 pt-2">
              <h3 className="text-sm font-semibold text-slate-200">
                Submitted Appeals ({session.appeals.length})
              </h3>
              {session.appeals.map((a) => (
                <div
                  key={a.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium capitalize text-slate-100">
                      {a.reason_category.replace(/_/g, " ")}
                    </span>
                    <Badge variant="outline" className="capitalize">
                      {a.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="text-slate-300">{a.explanation}</p>
                  {a.resolution_note ? (
                    <p className="text-emerald-300">Resolution: {a.resolution_note}</p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {canDeleteTelemetry ? (
            <div className="flex justify-end pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPurging}
                onClick={() => void handlePurgeTelemetry()}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {isPurging ? "Purging..." : "Delete Session Metadata"}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <AppealForm
        events={events}
        isSubmitting={isSubmittingAppeal}
        onSubmitAppeal={handleAppealSubmit}
      />
    </div>
  );
}
