"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { FinalPlacementReportCard } from "@/components/placements/final-placement-report";
import { PlacementSchedule } from "@/components/placements/placement-schedule";
import { RoundResultCard } from "@/components/placements/round-result-card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { placementsService } from "@/services/placements.service";
import type {
  PlacementDriveDetail,
  PlacementFinalReport,
  RoundResultPayload,
} from "@/types/placements";

export default function PlacementDriveResultsPage() {
  const params = useParams<{ driveId: string }>();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const driveId = params?.driveId;

  const [drive, setDrive] = useState<PlacementDriveDetail | null>(null);
  const [finalReport, setFinalReport] = useState<PlacementFinalReport | null>(null);
  const [roundResults, setRoundResults] = useState<RoundResultPayload[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAdvancingClock, setIsAdvancingClock] = useState(false);

  const loadResults = useCallback(async () => {
    if (!driveId) return;
    setLoadError(null);
    try {
      const data = await placementsService.getDriveResults(driveId);
      setDrive(data.drive);
      setFinalReport(data.final_report);
      setRoundResults(data.round_results);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load placement drive report.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [driveId]);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    void loadResults();
  }, [isAuthLoading, isAuthenticated, loadResults]);

  async function handleAdvanceClock(hours: number) {
    if (!driveId) return;
    setIsAdvancingClock(true);
    try {
      await placementsService.advanceSimulationClock(driveId, { hours });
      await loadResults();
      toast.success(`Simulation clock advanced +${hours} hours.`);
    } catch (err) {
      const { message } = extractApiError(err, "Failed to advance simulation clock.");
      toast.error(message);
    } finally {
      setIsAdvancingClock(false);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm">
              <Link href={driveId ? `/placements/${driveId}/overview` : "/placements"}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Drive Overview
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/placements/history">All Placement Drives</Link>
            </Button>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Loading final placement report...
            </div>
          ) : loadError || !drive || !finalReport ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span>{loadError || "Placement report not found."}</span>
            </div>
          ) : (
            <>
              <FinalPlacementReportCard report={finalReport} />

              {drive.schedule_mode !== "accelerated_practice" ? (
                <PlacementSchedule
                  drive={drive}
                  onAdvanceClock={(h) => void handleAdvanceClock(h)}
                  isAdvancingClock={isAdvancingClock}
                />
              ) : null}

              <section className="space-y-4">
                <h2 className="text-lg font-semibold text-foreground">
                  Round-Wise Breakdown ({roundResults.length})
                </h2>
                <div className="space-y-4">
                  {roundResults.map((rr) => (
                    <RoundResultCard key={rr.round_id} result={rr} />
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
