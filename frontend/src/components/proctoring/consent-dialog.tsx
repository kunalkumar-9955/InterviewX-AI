"use client";

import React, { useState } from "react";
import { CheckCircle2, Info, Lock, ShieldCheck, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProctoringPolicy } from "@/types/proctoring";

interface ConsentDialogProps {
  policy: ProctoringPolicy;
  consentAccepted: boolean;
  isSubmitting: boolean;
  onAccept: () => void;
  onDecline?: () => void;
}

export function ConsentDialog({
  policy,
  consentAccepted,
  isSubmitting,
  onAccept,
  onDecline,
}: ConsentDialogProps) {
  const [checkedAck, setCheckedAck] = useState(consentAccepted);

  return (
    <Card className="border-slate-800/90 bg-slate-900/80" data-testid="proctoring-consent-dialog">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <CardTitle className="text-base">Assessment Integrity &amp; Privacy Disclosure</CardTitle>
          </div>
          <Badge variant={consentAccepted ? "success" : "secondary"}>
            {consentAccepted ? "Consent Recorded" : `Policy v${policy.version}`}
          </Badge>
        </div>
        <CardDescription>
          Explicit informed consent is required before browser, vision, or audio monitoring activates.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-xs text-slate-300">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1">
            <p className="font-semibold text-slate-100">Sensors &amp; Signals Requested</p>
            <ul className="list-disc pl-4 space-y-1 text-slate-300">
              <li>
                Fullscreen, tab visibility &amp; clipboard focus state (
                {policy.require_fullscreen ? "Required" : "Recommended"})
              </li>
              <li>
                Local camera face presence ({policy.require_camera ? "Required by policy" : "Optional local check"})
              </li>
              <li>
                Local microphone voice-activity check (
                {policy.require_microphone ? "Required by policy" : "Optional / shared with interview mic"})
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1">
            <p className="font-semibold text-slate-100">Privacy &amp; Data Handling</p>
            <ul className="list-disc pl-4 space-y-1 text-slate-300">
              <li>
                <strong>Processed Locally:</strong> Video frames &amp; audio levels are analyzed inside
                your browser (no biometric or facial recognition).
              </li>
              <li>
                <strong>Stored Evidence:</strong>{" "}
                {policy.store_evidence_snapshots
                  ? "Limited snapshots enabled with disclosure."
                  : "Zero continuous video, audio recordings, or screenshots stored."}
              </li>
              <li>
                <strong>Retention Window:</strong> Metadata retained for {policy.retention_days} days,
                with deletion &amp; appeal rights.
              </li>
            </ul>
          </div>
        </div>

        <div
          role="note"
          className="flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 text-slate-200"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          <p>
            Automated signals highlight events for human review and never prove cheating or impose
            automatic bans. If a flagged event occurs, you can inspect the event timeline and submit
            a written appeal after the assessment.
          </p>
        </div>

        {!consentAccepted ? (
          <>
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/70 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={checkedAck}
                onChange={(e) => setCheckedAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-slate-900 accent-sky-500"
              />
              <span className="text-slate-200">
                I have read how local proctoring signals work, understand retention ({policy.retention_days} days)
                and my right to request human review or appeal, and consent to enable monitoring.
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                disabled={!checkedAck || isSubmitting}
                onClick={onAccept}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Accept &amp; Enable Monitoring
              </Button>
              {onDecline ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={onDecline}
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Decline Monitoring
                </Button>
              ) : null}
            </div>
          </>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Explicit consent confirmed. Proceed with readiness verification below.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
