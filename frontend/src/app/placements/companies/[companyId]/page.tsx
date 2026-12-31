"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { CompanyDetails } from "@/components/placements/company-details";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { placementsService } from "@/services/placements.service";
import type { CompanyDetail } from "@/types/placements";

export default function CompanyDetailPage() {
  const params = useParams<{ companyId: string }>();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const companyId = params?.companyId;

  const [company, setCompany] = useState<CompanyDetail | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadCompany = useCallback(async () => {
    if (!companyId) return;
    setLoadError(null);
    try {
      const detail = await placementsService.getCompanyDetail(companyId);
      setCompany(detail);
      if (detail.roles[0]) {
        setSelectedRoleId(detail.roles[0].id);
      }
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load company template.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    void loadCompany();
  }, [isAuthLoading, isAuthenticated, loadCompany]);

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-5xl space-y-6">
          <Button asChild variant="ghost" size="sm">
            <Link href="/placements">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Placement Catalogue
            </Link>
          </Button>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Loading company roles and round pattern...
            </div>
          ) : loadError || !company ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span>{loadError || "Company not found."}</span>
            </div>
          ) : (
            <CompanyDetails
              company={company}
              selectedRoleId={selectedRoleId}
              onSelectRole={(role) => setSelectedRoleId(role.id)}
            />
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
