"use client";

import React from "react";
import Link from "next/link";
import { Building2, ExternalLink, Info, ShieldCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CompanyDetail, CompanyRole } from "@/types/placements";

interface CompanyDetailsProps {
  company: CompanyDetail;
  selectedRoleId: string | null;
  onSelectRole: (role: CompanyRole) => void;
}

export function CompanyDetails({
  company,
  selectedRoleId,
  onSelectRole,
}: CompanyDetailsProps) {
  const selectedRole =
    company.roles.find((r) => r.id === selectedRoleId) ?? company.roles[0] ?? null;
  const tpl = selectedRole?.active_template ?? null;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{company.industry}</Badge>
              {tpl ? (
                <Badge variant="secondary">
                  {tpl.verification_status === "verified_public"
                    ? "Public Pattern Referenced"
                    : "Illustrative Simulation"}
                </Badge>
              ) : null}
              {tpl ? <Badge variant="outline">Template v{tpl.version}</Badge> : null}
            </div>

            <div className="flex items-center gap-2.5">
              <Building2 className="h-6 w-6 text-sky-400" aria-hidden="true" />
              <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
                {company.name} Placement Simulation
              </h1>
            </div>
            <p className="max-w-3xl text-sm text-slate-300">{company.description}</p>
          </div>

          {company.official_website ? (
            <a
              href={company.official_website}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 text-xs text-sky-400 hover:underline"
            >
              Official Careers
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        {tpl ? (
          <div className="mt-4 flex flex-col gap-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3.5 text-xs text-slate-300 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
              <div>
                <p>{tpl.affiliation_disclaimer}</p>
                {tpl.source_reference ? (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Reference: {tpl.source_reference} &bull; Last checked: {tpl.last_verified_at}
                  </p>
                ) : null}
              </div>
            </div>
            {selectedRole ? (
              <Button asChild size="sm" className="shrink-0">
                <Link href={`/placements/create?companyId=${company.id}&roleId=${selectedRole.id}`}>
                  Configure {selectedRole.title} Drive
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      <Card className="bg-slate-900/60">
        <CardHeader>
          <CardTitle>Available Job Roles ({company.roles.length})</CardTitle>
          <CardDescription>
            Select a role to inspect its skills, round pipeline, and qualification thresholds.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {company.roles.map((role) => {
            const active = selectedRole?.id === role.id;
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => onSelectRole(role)}
                className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? "border-sky-500/60 bg-sky-500/10"
                    : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">{role.title}</span>
                  <Badge variant="outline" className="capitalize text-[11px]">
                    {role.experience_level}
                  </Badge>
                </div>
                <p className="text-xs text-slate-400">{role.description}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {role.required_skills.slice(0, 4).map((s) => (
                    <Badge key={s} variant="secondary" className="text-[10px]">
                      {s}
                    </Badge>
                  ))}
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {selectedRole && tpl ? (
        <Card className="bg-slate-900/60">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden="true" />
              <CardTitle>{selectedRole.title} &mdash; Round Structure Preview</CardTitle>
            </div>
            <CardDescription>{tpl.preparation_guidance}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {tpl.round_templates.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">Round {r.round_number}</Badge>
                    <span className="text-sm font-medium text-slate-100">{r.name}</span>
                    <Badge variant="secondary" className="capitalize text-[11px]">
                      {r.difficulty}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-400">Topics: {r.topics.join(", ")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                  <span>{r.duration_minutes} min</span>
                  <span>{r.question_count} Qs</span>
                  <span>Pass &ge; {r.passing_percentage}%</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
