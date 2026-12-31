"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Loader2, Plus } from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { PlacementHistoryPanel } from "@/components/placements/placement-history";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { placementsService } from "@/services/placements.service";
import type { PlacementDriveSummary, PlacementHistorySummary } from "@/types/placements";

export default function PlacementHistoryPage() {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [drives, setDrives] = useState<PlacementDriveSummary[]>([]);
  const [summary, setSummary] = useState<PlacementHistorySummary>({
    total_drives: 0,
    completed_drives: 0,
    simulated_selections: 0,
    average_overall_percentage: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await placementsService.getHistory();
      setDrives(data.drives);
      setSummary(data.summary);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load placement simulation history.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    void loadHistory();
  }, [isAuthLoading, isAuthenticated, loadHistory]);

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm">
              <Link href="/placements">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Placement Catalogue
              </Link>
            </Button>

            <Button asChild size="sm">
              <Link href="/placements/create">
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Placement Drive
              </Link>
            </Button>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Placement Simulation History
          </h1>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Loading simulation history...
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
          ) : (
            <PlacementHistoryPanel drives={drives} summary={summary} />
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
