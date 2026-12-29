"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ClipboardCheck, Loader2, Shield } from "lucide-react";
import { toast } from "sonner";

import { EventTimeline } from "@/components/proctoring/event-timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { extractApiError } from "@/lib/api-client";
import { proctoringService } from "@/services/proctoring.service";
import type {
  AdminReviewDetail,
  AdminReviewListItem,
  ProctoringEventReviewState,
  ProctoringReviewStatus,
} from "@/types/proctoring";

export function ProctoringReviewPanel() {
  const [reviews, setReviews] = useState<AdminReviewListItem[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<AdminReviewDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const [reviewStatus, setReviewStatus] = useState<ProctoringReviewStatus>("cleared");
  const [candidateNote, setCandidateNote] = useState("");
  const [privateNote, setPrivateNote] = useState("");
  const [finalDecision, setFinalDecision] = useState("cleared_after_review");
  const [eventVerdicts, setEventVerdicts] = useState<Record<string, ProctoringEventReviewState>>({});

  const [appealResolutionNote, setAppealResolutionNote] = useState("");

  const loadQueue = useCallback(async () => {
    setLoadError(null);
    try {
      const list = await proctoringService.listAdminReviews();
      setReviews(list);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load admin review queue.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleSelectReview(reviewId: string) {
    try {
      const detail = await proctoringService.getAdminReviewDetail(reviewId);
      setSelectedDetail(detail);
      setReviewStatus(detail.status === "pending_review" ? "cleared" : detail.status);
      setCandidateNote(detail.candidate_summary_note || "");
      setPrivateNote(detail.private_admin_notes || "");
      setFinalDecision(detail.final_decision || "cleared_after_review");
      const map: Record<string, ProctoringEventReviewState> = {};
      for (const ev of detail.events) {
        map[ev.id] = ev.review_state;
      }
      setEventVerdicts(map);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load review details.");
      toast.error(message);
    }
  }

  async function handleResolveReview(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDetail) return;
    setIsResolving(true);
    try {
      const updates = Object.entries(eventVerdicts).map(([event_id, review_state]) => ({
        event_id,
        review_state,
      }));
      const updated = await proctoringService.resolveAdminReview(selectedDetail.id, {
        status: reviewStatus,
        candidate_summary_note: candidateNote,
        private_admin_notes: privateNote,
        final_decision: finalDecision,
        event_updates: updates,
      });
      setSelectedDetail(updated);
      await loadQueue();
      toast.success("Proctoring review saved and audited.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to resolve proctoring review.");
      toast.error(message);
    } finally {
      setIsResolving(false);
    }
  }

  async function handleResolveAppeal(
    appealId: string,
    status: "accepted" | "rejected" | "needs_more_info"
  ) {
    setIsResolving(true);
    try {
      await proctoringService.resolveAdminAppeal(appealId, {
        status,
        resolution_note: appealResolutionNote || `Appeal marked ${status.replace(/_/g, " ")}.`,
      });
      if (selectedDetail) {
        await handleSelectReview(selectedDetail.id);
      }
      await loadQueue();
      toast.success("Candidate appeal updated.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to update appeal.");
      toast.error(message);
    } finally {
      setIsResolving(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
        Loading administrative review queue...
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
        <span>{loadError}</span>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12" data-testid="admin-proctoring-review-panel">
      <Card className="bg-slate-900/70 lg:col-span-5">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <CardTitle className="text-base">Flagged Sessions &amp; Appeals ({reviews.length})</CardTitle>
          </div>
          <CardDescription>
            Review behavioral vs technical signals before any integrity conclusion is recorded.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {reviews.length === 0 ? (
            <p className="text-xs text-slate-400">No sessions require administrative review.</p>
          ) : (
            reviews.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => void handleSelectReview(r.id)}
                className={`w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                  selectedDetail?.id === r.id
                    ? "border-sky-500 bg-sky-500/10"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">{r.candidate_name}</span>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {r.status.replace(/_/g, " ")}
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-400">{r.candidate_email}</p>
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-slate-300">
                  <span>{r.assessment_type.replace(/_/g, " ")}</span>
                  <span>&bull; Risk {r.risk_score}/100</span>
                  {r.pending_appeals_count > 0 ? (
                    <Badge variant="secondary" className="text-[10px]">
                      {r.pending_appeals_count} appeal(s)
                    </Badge>
                  ) : null}
                </div>
              </button>
            ))
          )}
        </CardContent>
      </Card>

      <div className="space-y-5 lg:col-span-7">
        {!selectedDetail ? (
          <Card className="bg-slate-900/60">
            <CardContent className="p-8 text-center text-xs text-slate-400">
              Select a flagged session on the left to inspect its timeline, signals, and appeals.
            </CardContent>
          </Card>
        ) : (
          <>
            <Card className="bg-slate-900/75" data-testid="admin-review-detail-card">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{selectedDetail.candidate_name}</CardTitle>
                    <CardDescription>
                      {selectedDetail.candidate_email} &bull; Risk {selectedDetail.session.risk_score}/100 (
                      {selectedDetail.session.risk_level.replace(/_/g, " ")})
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="capitalize">
                    {selectedDetail.status.replace(/_/g, " ")}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <p className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-slate-300">
                  {selectedDetail.session.risk_explanation?.explanation || "No risk summary."}
                </p>

                <div className="space-y-2">
                  <h3 className="font-semibold text-slate-200">
                    Event Verdicts ({selectedDetail.events.length})
                  </h3>
                  {selectedDetail.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5"
                    >
                      <div>
                        <span className="font-medium capitalize text-slate-100">
                          #{ev.sequence_number} {ev.event_type.replace(/_/g, " ")}
                        </span>
                        <p className="text-[11px] text-slate-400">
                          {ev.classification.replace(/_/g, " ")} &bull; weight {ev.weight_applied} &bull; conf{" "}
                          {Math.round(ev.confidence * 100)}%
                        </p>
                      </div>
                      <select
                        aria-label={`Verdict for event ${ev.sequence_number}`}
                        value={eventVerdicts[ev.id] || ev.review_state}
                        onChange={(e) =>
                          setEventVerdicts((prev) => ({
                            ...prev,
                            [ev.id]: e.target.value as ProctoringEventReviewState,
                          }))
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                      >
                        <option value="unreviewed">Unreviewed</option>
                        <option value="valid">Valid Indicator</option>
                        <option value="invalid">Invalid / False Positive</option>
                        <option value="inconclusive">Inconclusive</option>
                      </select>
                    </div>
                  ))}
                </div>

                <form onSubmit={(e) => void handleResolveReview(e)} className="space-y-3 border-t border-slate-800 pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="admin-review-status" className="text-xs">
                        Review Outcome
                      </Label>
                      <select
                        id="admin-review-status"
                        value={reviewStatus}
                        onChange={(e) => setReviewStatus(e.target.value as ProctoringReviewStatus)}
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                      >
                        <option value="under_review">Under Review</option>
                        <option value="cleared">Cleared</option>
                        <option value="inconclusive">Inconclusive</option>
                        <option value="needs_more_info">Needs More Info</option>
                        <option value="flagged_confirmed">Flagged Confirmed</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="admin-final-decision" className="text-xs">
                        Decision Code
                      </Label>
                      <Input
                        id="admin-final-decision"
                        value={finalDecision}
                        onChange={(e) => setFinalDecision(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="admin-candidate-note" className="text-xs">
                      Candidate-Visible Summary Note
                    </Label>
                    <Textarea
                      id="admin-candidate-note"
                      rows={2}
                      value={candidateNote}
                      onChange={(e) => setCandidateNote(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="admin-private-note" className="text-xs">
                      Private Admin Notes (Never shown to candidate)
                    </Label>
                    <Textarea
                      id="admin-private-note"
                      rows={2}
                      value={privateNote}
                      onChange={(e) => setPrivateNote(e.target.value)}
                    />
                  </div>

                  <Button type="submit" size="sm" disabled={isResolving}>
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    {isResolving ? "Saving Review..." : "Save Review Decision"}
                  </Button>
                </form>

                {selectedDetail.appeals.length > 0 ? (
                  <div className="space-y-2.5 border-t border-slate-800 pt-4">
                    <h3 className="font-semibold text-slate-200">
                      Candidate Appeals ({selectedDetail.appeals.length})
                    </h3>
                    <Input
                      aria-label="Appeal resolution note"
                      placeholder="Optional candidate-visible appeal note..."
                      value={appealResolutionNote}
                      onChange={(e) => setAppealResolutionNote(e.target.value)}
                    />
                    {selectedDetail.appeals.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium capitalize text-slate-100">
                            {a.reason_category.replace(/_/g, " ")}
                          </span>
                          <Badge variant="outline" className="capitalize">
                            {a.status.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <p className="text-slate-300">{a.explanation}</p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={isResolving}
                            onClick={() => void handleResolveAppeal(a.id, "accepted")}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Accept Appeal
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isResolving}
                            onClick={() => void handleResolveAppeal(a.id, "needs_more_info")}
                          >
                            Request Info
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={isResolving}
                            onClick={() => void handleResolveAppeal(a.id, "rejected")}
                          >
                            Reject
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="space-y-2 border-t border-slate-800 pt-4">
                  <h3 className="font-semibold text-slate-200">
                    Audit Trail ({selectedDetail.audit_logs.length})
                  </h3>
                  <EventTimeline
                    events={selectedDetail.events}
                    emptyLabel="No raw events recorded."
                  />
                  <ul className="space-y-1 text-[11px] text-slate-400">
                    {selectedDetail.audit_logs.map((log) => (
                      <li key={log.id}>
                        {log.action} &bull; {log.actor_email || "system"} &bull;{" "}
                        {new Date(log.created_at).toLocaleString()}
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
