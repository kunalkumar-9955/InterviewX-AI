"use client";

import React, { useState } from "react";
import { AlertCircle, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ProctoringEvent } from "@/types/proctoring";

interface AppealFormProps {
  events: ProctoringEvent[];
  isSubmitting: boolean;
  onSubmitAppeal: (payload: {
    reason_category:
      | "technical_issue"
      | "environment_noise"
      | "accessibility_need"
      | "false_positive"
      | "other";
    explanation: string;
    related_event_id?: string | null;
  }) => Promise<void>;
}

export function AppealForm({ events, isSubmitting, onSubmitAppeal }: AppealFormProps) {
  const [reasonCategory, setReasonCategory] = useState<
    "technical_issue" | "environment_noise" | "accessibility_need" | "false_positive" | "other"
  >("false_positive");
  const [relatedEventId, setRelatedEventId] = useState("");
  const [explanation, setExplanation] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectableEvents = events.filter((e) => e.classification === "behavioral_indicator");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    if (explanation.trim().length < 10) {
      setErrorMessage("Please write at least 10 characters explaining the context.");
      return;
    }
    try {
      await onSubmitAppeal({
        reason_category: reasonCategory,
        explanation: explanation.trim(),
        related_event_id: relatedEventId || null,
      });
      setExplanation("");
      setRelatedEventId("");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to submit appeal.");
    }
  }

  return (
    <Card className="border-slate-800/90 bg-slate-900/75" data-testid="proctoring-appeal-form">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <CardTitle className="text-base">Request Human Review / Submit Appeal</CardTitle>
        </div>
        <CardDescription>
          Provide context if a false positive, household noise, hardware interruption, or
          accessibility need occurred during your assessment.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="appeal-reason-category" className="text-xs">
                Appeal Category
              </Label>
              <select
                id="appeal-reason-category"
                value={reasonCategory}
                onChange={(e) =>
                  setReasonCategory(
                    e.target.value as
                      | "technical_issue"
                      | "environment_noise"
                      | "accessibility_need"
                      | "false_positive"
                      | "other"
                  )
                }
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
              >
                <option value="false_positive">Detection False Positive</option>
                <option value="technical_issue">Technical / Hardware / Network Issue</option>
                <option value="environment_noise">Household / Ambient Environment</option>
                <option value="accessibility_need">Accessibility or Assistive Setup</option>
                <option value="other">Other Context</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="appeal-related-event" className="text-xs">
                Related Event (Optional)
              </Label>
              <select
                id="appeal-related-event"
                value={relatedEventId}
                onChange={(e) => setRelatedEventId(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
              >
                <option value="">General session review</option>
                {selectableEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    #{ev.sequence_number} {ev.event_type.replace(/_/g, " ")} ({ev.severity})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="appeal-explanation" className="text-xs">
              Written Explanation
            </Label>
            <Textarea
              id="appeal-explanation"
              rows={3}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explain what happened during this event..."
            />
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={isSubmitting}>
              {isSubmitting ? "Submitting Appeal..." : "Submit Appeal for Review"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
