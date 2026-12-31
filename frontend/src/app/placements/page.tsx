"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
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
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { placementsService } from "@/services/placements.service";
import type { CompanySummary, PlacementDriveSummary } from "@/types/placements";

export default function PlacementsPage() {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [drives, setDrives] = useState<PlacementDriveSummary[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    let cancelled = false;
    setLoadError(null);
    Promise.all([
      placementsService.listCompanies({ search, category }),
      placementsService.listDrives(),
    ])
      .then(([companyList, driveList]) => {
        if (cancelled) return;
        setCompanies(companyList);
        setDrives(driveList);
      })
      .catch((err) => {
        if (cancelled) return;
        const { message } = extractApiError(err, "Unable to load placement simulator.");
        setLoadError(message);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, isAuthLoading, isAuthenticated, search]);

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-6">
          <section className="grid gap-6 rounded-2xl border border-border bg-card p-5 sm:p-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-3 lg:col-span-8">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">Available Now</Badge>
                <Badge variant="secondary">Placement Drive Simulator</Badge>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Company Placement Drives
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Simulate multi-round campus and engineering hiring pipelines &mdash; including Josh
                Technology Group, IT services, FinTech, and product companies &mdash; with
                aptitude assessments, technical tests, DSA coding problems, and integrated AI
                interviews.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button asChild>
                  <Link href="/placements/create">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Start Placement Drive
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/placements/history">
                    <History className="h-4 w-4" aria-hidden="true" />
                    Drive History
                  </Link>
                </Button>
              </div>
            </div>
            <div className="hidden lg:col-span-4 lg:block">
              <div className="overflow-hidden rounded-xl border border-border bg-slate-950 shadow-sm">
                <Image
                  src="/images/placement-coding-showcase.svg"
                  alt="Multi-round placement drive pipeline and DSA assessment showcase"
                  width={800}
                  height={500}
                  priority
                  unoptimized
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
            </div>
          </section>

          <div
            role="note"
            className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5 text-xs text-foreground/85"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>
              All company tracks are independent practice simulations built from publicly reported
              candidate experiences and original practice items. InterviewX AI is not officially
              affiliated with any listed company.
            </span>
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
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
              className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value="">All Categories</option>
              <option value="it_services">IT Services</option>
              <option value="product_faang">Product &amp; Cloud</option>
              <option value="consulting">Consulting</option>
              <option value="enterprise">Enterprise &amp; Product Eng</option>
              <option value="fintech">FinTech</option>
              <option value="cloud_saas">Cloud &amp; SaaS</option>
            </select>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Loading company placement catalogue...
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
            <>
              {drives.length > 0 ? (
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Briefcase className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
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
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">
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
                <h2 className="text-lg font-semibold text-foreground">
                  Company Templates ({companies.length})
                </h2>
                {companies.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-muted/35 p-8 text-center text-sm text-muted-foreground">
                    No companies matched your current search criteria.
                  </div>
                ) : (
                  <div className="grid items-stretch gap-5 md:grid-cols-2 lg:grid-cols-3">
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
