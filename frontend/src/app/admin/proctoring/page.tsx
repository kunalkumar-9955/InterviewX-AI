"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft } from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { ProctoringReviewPanel } from "@/components/proctoring/review-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";

export default function AdminProctoringReviewsPage() {
  const { user } = useAuth();

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="success">Phase 7 Admin Console</Badge>
                <Badge variant="outline">Audited Human Review</Badge>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-50">
                Proctoring Integrity Reviews &amp; Appeals
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                Inspect event timelines, separate technical interruptions from behavioral signals,
                resolve candidate appeals, and maintain an immutable audit trail.
              </p>
            </div>

            <Button asChild variant="ghost" size="sm" className="text-slate-300">
              <Link href="/dashboard">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Dashboard
              </Link>
            </Button>
          </div>

          {user && !user.is_staff ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>Administrator privileges (staff role) are required to review flagged sessions.</span>
            </div>
          ) : (
            <ProctoringReviewPanel />
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
