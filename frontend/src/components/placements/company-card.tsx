"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Building2, Globe } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CompanyCategory, CompanySummary } from "@/types/placements";

const CATEGORY_LABELS: Record<CompanyCategory, string> = {
  it_services: "IT Services",
  product_faang: "Product & Cloud",
  consulting: "Consulting",
  fintech: "FinTech",
  cloud_saas: "Cloud & SaaS",
  enterprise: "Enterprise",
};

export function CompanyCard({ company }: { company: CompanySummary }) {
  return (
    <Card className="flex h-full flex-col transition-colors hover:border-sky-500/50">
      <CardHeader className="space-y-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <Badge variant="outline" className="shrink-0 whitespace-nowrap text-[11px]">
            {CATEGORY_LABELS[company.company_category] || company.company_category}
          </Badge>
        </div>

        <div className="min-w-0 space-y-1">
          <CardTitle className="break-words text-lg leading-snug text-foreground">
            {company.name}
          </CardTitle>
          <p className="text-xs leading-snug text-muted-foreground">{company.industry}</p>
        </div>

        <CardDescription className="text-xs leading-relaxed text-muted-foreground">
          {company.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4 pt-0">
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Available Roles ({company.roles_count})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {company.role_titles.map((title) => (
              <Badge
                key={title}
                variant="secondary"
                className="max-w-full whitespace-normal px-2.5 py-1 text-left text-[11px] leading-snug"
              >
                {title}
              </Badge>
            ))}
          </div>
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
          {company.official_website ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Practice simulation
            </span>
          ) : (
            <span className="text-[11px] text-muted-foreground">Practice simulation</span>
          )}
          <Button asChild size="sm" variant="secondary" className="shrink-0">
            <Link href={`/placements/companies/${company.id}`}>
              Explore Roles ({company.roles_count})
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
