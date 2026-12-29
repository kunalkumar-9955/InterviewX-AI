"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  History,
  Info,
  Loader2,
  Plus,
  Search,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { CompanyCard } from "@/components/placements/company-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { extractApiError } from "@/lib/api-client";
import { placementsService } from "@/services/placements.service";
import type { CompanySummary, PlacementDriveSummary } from "@/types/placements";

export default function PlacementsPage() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [drives, setDrives] = useState<PlacementDriveSummary[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async (searchVal: string, catVal: string) => {
    setLoadError(null);
    try {
      const [companyList, driveList] = await Promise.all([
        placementsService.listCompanies({ search: searchVal, category: catVal }),
        placementsService.listDrives(),
      ]);
      setCompanies(companyList);
      setDrives(driveList);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load placement simulator.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(search, category);
  }, [category, loadData, search]);

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="success">Phase 6 Active</Badge>
                <Badge variant="secondary">Placement Drive Simulator</Badge>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
                Company Placement Drives
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Simulate multi-round campus and engineering hiring pipelines with aptitude tests,
                technical assessments, and Phase 3–5 AI interviews.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button asChild variant="outline">
                <Link href="/placements/history">
                  <History className="h-4 w-4" aria-hidden="true" />
                  Drive History
                </Link>
              </Button>
              <Button asChild>
                <Link href="/placements/create">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Start Placement Drive
                </Link>
              </Button>
            </div>
          </div>

          <div
            role="note"
            className="flex items-start gap-2 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5 text-xs text-slate-300"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
            <span>
              All company tracks are illustrative recruitment simulations built from publicly
              documented hiring patterns and original practice items. InterviewX AI is not
              officially affiliated with any listed company.
            </span>
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <Input
                aria-label="Search companies or roles"
                placeholder="Search companies, industries, or roles (e.g. TCS, Amazon, Backend Developer)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <select
              aria-label="Filter by company category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 rounded-md border border-slate-800 bg-slate-950 px-3 text-sm text-slate-100"
            >
              <option value="">All Categories</option>
              <option value="it_services">IT Services</option>
              <option value="product_faang">Product &amp; Cloud</option>
              <option value="consulting">Consulting</option>
            </select>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
              Loading company placement catalogue...
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
          ) : (
            <>
              {drives.length > 0 ? (
                <Card className="bg-slate-900/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Briefcase className="h-4 w-4 text-sky-400" aria-hidden="true" />
                        <CardTitle className="text-base">
                          Your Recent Placement Drives ({drives.length})
                        </CardTitle>
                      </div>
                      <Button asChild variant="ghost" size="sm">
                        <Link href="/placements/history">View All</Link>
                      </Button>
                    </div>
                    <CardDescription className="text-xs">
                      Continue active rounds or inspect your placement reports.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {drives.slice(0, 3).map((drive) => (
                      <div
                        key={drive.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-100">
                            {drive.company_name} &mdash; {drive.role_title}
                          </span>
                          <Badge variant="outline" className="capitalize">
                            {drive.status.replace(/_/g, " ")}
                          </Badge>
                          <Badge variant="secondary" className="capitalize">
                            {drive.final_outcome.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <Button asChild size="sm" variant="secondary">
                          <Link href={`/placements/${drive.id}/overview`}>
                            Open Drive
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              <section className="space-y-4">
                <h2 className="text-lg font-semibold text-slate-100">
                  Company Templates ({companies.length})
                </h2>
                {companies.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    No companies matched your current search criteria.
                  </p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {companies.map((company) => (
                      <CompanyCard key={company.id} company={company} />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
