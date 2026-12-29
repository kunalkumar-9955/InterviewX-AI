"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Info,
  Loader2,
  Play,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { PlacementRoundTimeline } from "@/components/placements/placement-round-timeline";
import { PlacementSchedule } from "@/components/placements/placement-schedule";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { placementsService } from "@/services/placements.service";
import type { PlacementDriveDetail, PlacementRound } from "@/types/placements";

export default function PlacementDriveOverviewPage() {
  const params = useParams<{ driveId: string }>();
  const router = useRouter();
  const driveId = params?.driveId;

  const [drive, setDrive] = useState<PlacementDriveDetail | null>(null);
  const [rounds, setRounds] = useState<PlacementRound[]>([]);
  const [disclaimer, setDisclaimer] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isStartingDrive, setIsStartingDrive] = useState(false);
  const [startingRoundId, setStartingRoundId] = useState<string | null>(null);
  const [isAdvancingClock, setIsAdvancingClock] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!driveId) return;
    setLoadError(null);
    try {
      const data = await placementsService.getDriveOverview(driveId);
      setDrive(data.drive);
      setRounds(data.rounds);
      setDisclaimer(data.disclaimer);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load placement drive overview.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [driveId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleStartDrive() {
    if (!driveId) return;
    setIsStartingDrive(true);
    try {
      const updated = await placementsService.startDrive(driveId);
      setDrive(updated);
      setRounds(updated.rounds);
      toast.success("Placement drive is now active.");
    } catch (err) {
      const { message } = extractApiError(err, "Failed to start placement drive.");
      toast.error(message);
    } finally {
      setIsStartingDrive(false);
    }
  }

  async function handleStartRound(roundId: string) {
    if (!driveId) return;
    setStartingRoundId(roundId);
    try {
      await placementsService.startRound(driveId, roundId);
      router.push(`/placements/${driveId}/round/${roundId}`);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to start this round.");
      toast.error(message);
      await loadOverview();
    } finally {
      setStartingRoundId(null);
    }
  }

  async function handleAdvanceClock(hours: number) {
    if (!driveId) return;
    setIsAdvancingClock(true);
    try {
      const updated = await placementsService.advanceSimulationClock(driveId, { hours });
      setDrive(updated);
      setRounds(updated.rounds);
      toast.success(`Simulation clock advanced +${hours} hours.`);
    } catch (err) {
      const { message } = extractApiError(err, "Failed to advance simulation clock.");
      toast.error(message);
    } finally {
      setIsAdvancingClock(false);
    }
  }

  async function handleWithdraw() {
    if (!driveId) return;
    setIsWithdrawing(true);
    try {
      await placementsService.cancelDrive(driveId);
      toast.success("Placement drive withdrawn.");
      router.push(`/placements/${driveId}/results`);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to withdraw from drive.");
      toast.error(message);
    } finally {
      setIsWithdrawing(false);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm" className="text-slate-300">
              <Link href="/placements">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Placement Catalogue
              </Link>
            </Button>

            {drive ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link href={`/placements/${drive.id}/results`}>
                    View Final Report
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
                {drive.status !== "completed" &&
                drive.status !== "rejected" &&
                drive.status !== "cancelled" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isWithdrawing}
                    onClick={() => void handleWithdraw()}
                    className="border-red-500/40 text-red-300 hover:bg-red-500/10"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Withdraw Drive
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" aria-hidden="true" />
              Loading drive rounds and schedule...
            </div>
          ) : loadError || !drive ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{loadError || "Placement drive not found."}</span>
            </div>
          ) : (
            <>
              <section className="space-y-3 rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="capitalize">
                        {drive.status.replace(/_/g, " ")}
                      </Badge>
                      <Badge variant="secondary">Template v{drive.template_version}</Badge>
                      <Badge
                        variant={
                          drive.eligibility_status === "eligible"
                            ? "success"
                            : drive.eligibility_status === "ineligible"
                              ? "warning"
                              : "secondary"
                        }
                      >
                        {drive.eligibility_details?.practice_label || drive.eligibility_status}
                      </Badge>
                    </div>
                    <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
                      {drive.company_name} &mdash; {drive.role_title}
                    </h1>
                    <p className="text-xs text-slate-400">
                      {drive.resume_filename
                        ? `Attached resume: ${drive.resume_filename}`
                        : "Role-only simulation"}{" "}
                      &bull; {rounds.length} recruitment round(s)
                    </p>
                  </div>

                  {drive.status === "ready" || drive.status === "registered" ? (
                    <Button
                      type="button"
                      onClick={() => void handleStartDrive()}
                      disabled={isStartingDrive}
                    >
                      {isStartingDrive ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="h-4 w-4" aria-hidden="true" />
                      )}
                      Start Drive
                    </Button>
                  ) : null}
                </div>

                {disclaimer ? (
                  <div className="flex items-start gap-2 rounded-lg border border-sky-500/20 bg-sky-500/5 p-3 text-xs text-slate-300">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                    <span>{disclaimer}</span>
                  </div>
                ) : null}

                {drive.eligibility_details?.reasons && drive.eligibility_details.reasons.length > 0 ? (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Eligibility Note</p>
                      <p>{drive.eligibility_details.reasons.join(" ")}</p>
                    </div>
                  </div>
                ) : null}
              </section>

              <PlacementSchedule
                drive={drive}
                onAdvanceClock={(h) => void handleAdvanceClock(h)}
                isAdvancingClock={isAdvancingClock}
              />

              <Card className="bg-slate-900/60">
                <CardHeader>
                  <CardTitle>Complete Recruitment Round Pipeline ({rounds.length})</CardTitle>
                  <CardDescription>
                    Every round, topic scope, duration, qualification threshold, and simulated
                    release window for this drive.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <PlacementRoundTimeline
                    driveId={drive.id}
                    rounds={rounds}
                    userTimezone={drive.user_timezone}
                    onStartRound={(rid) => void handleStartRound(rid)}
                    isStartingRoundId={startingRoundId}
                  />
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
