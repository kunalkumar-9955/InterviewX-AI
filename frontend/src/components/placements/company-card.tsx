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
    <Card className="flex flex-col justify-between bg-slate-900/60 transition-colors hover:border-slate-700">
      <CardHeader className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <CardTitle className="text-base">{company.name}</CardTitle>
              <p className="text-xs text-slate-400">{company.industry}</p>
            </div>
          </div>
          <Badge variant="outline" className="text-[11px]">
            {CATEGORY_LABELS[company.company_category] || company.company_category}
          </Badge>
        </div>
        <CardDescription className="line-clamp-2 text-xs leading-relaxed">
          {company.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {company.role_titles.slice(0, 3).map((title) => (
            <Badge key={title} variant="secondary" className="text-[11px]">
              {title}
            </Badge>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          {company.official_website ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Globe className="h-3 w-3" aria-hidden="true" />
              Public pattern
            </span>
          ) : (
            <span />
          )}
          <Button asChild size="sm" variant="secondary">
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
