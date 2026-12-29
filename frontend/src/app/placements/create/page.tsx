"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { RoleSelector } from "@/components/placements/role-selector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { extractApiError } from "@/lib/api-client";
import { placementsService } from "@/services/placements.service";
import { resumeService } from "@/services/resume.service";
import type {
  CompanyDetail,
  CompanySummary,
  EligibilityCheckResult,
  ScheduleMode,
} from "@/types/placements";
import type { ResumeSummary } from "@/types/resume";

function CreatePlacementDriveContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preCompanyId = searchParams?.get("companyId") || "";
  const preRoleId = searchParams?.get("roleId") || "";

  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState(preCompanyId);
  const [companyDetail, setCompanyDetail] = useState<CompanyDetail | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState(preRoleId);
  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("accelerated_practice");

  // Eligibility details
  const [degree, setDegree] = useState("");
  const [branch, setBranch] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [cgpa, setCgpa] = useState("");
  const [activeBacklogs, setActiveBacklogs] = useState("0");
  const [experienceYears, setExperienceYears] = useState("0");
  const [skillsText, setSkillsText] = useState("");
  const [practiceOverride, setPracticeOverride] = useState(true);
  const [allowDuplicateActive, setAllowDuplicateActive] = useState(false);

  const [eligibilityResult, setEligibilityResult] = useState<EligibilityCheckResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([placementsService.listCompanies(), resumeService.listResumes()])
      .then(([compList, resList]) => {
        if (!active) return;
        setCompanies(compList);
        setResumes(resList.filter((r) => r.processing_status === "completed"));
        const initialComp = preCompanyId || compList[0]?.id || "";
        setSelectedCompanyId(initialComp);
      })
      .catch(() => {
        if (active) setErrorMessage("Failed to load companies or resumes.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [preCompanyId]);

  useEffect(() => {
    if (!selectedCompanyId) return;
    let active = true;
    placementsService
      .getCompanyDetail(selectedCompanyId)
      .then((detail) => {
        if (!active) return;
        setCompanyDetail(detail);
        const matchingRole = detail.roles.find((r) => r.id === preRoleId) ?? detail.roles[0];
        setSelectedRoleId(matchingRole?.id ?? "");
        setEligibilityResult(null);
      })
      .catch(() => {
        if (active) setCompanyDetail(null);
      });
    return () => {
      active = false;
    };
  }, [preRoleId, selectedCompanyId]);

  const buildEligibilityInput = useCallback(
    () => ({
      degree: degree.trim(),
      branch: branch.trim(),
      graduation_year: graduationYear ? Number(graduationYear) : null,
      cgpa: cgpa ? Number(cgpa) : null,
      active_backlogs: activeBacklogs !== "" ? Number(activeBacklogs) : null,
      experience_years: experienceYears !== "" ? Number(experienceYears) : null,
      skills: skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    }),
    [activeBacklogs, branch, cgpa, degree, experienceYears, graduationYear, skillsText]
  );

  async function handleCheckEligibility() {
    if (!selectedCompanyId || !selectedRoleId) return;
    setErrorMessage(null);
    try {
      const res = await placementsService.checkEligibility({
        company_id: selectedCompanyId,
        role_id: selectedRoleId,
        resume_id: selectedResumeId || null,
        candidate_eligibility_input: buildEligibilityInput(),
        practice_override: practiceOverride,
      });
      setEligibilityResult(res);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to evaluate eligibility.");
      setErrorMessage(message);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCompanyId || !selectedRoleId) {
      setErrorMessage("Please select a company and job role.");
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const tz =
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
          : "UTC";
      const drive = await placementsService.createDrive({
        company_id: selectedCompanyId,
        role_id: selectedRoleId,
        resume_id: selectedResumeId || null,
        schedule_mode: scheduleMode,
        candidate_eligibility_input: buildEligibilityInput(),
        practice_override: practiceOverride,
        allow_duplicate_active: allowDuplicateActive,
        user_timezone: tz,
      });
      toast.success("Placement simulation drive created!");
      router.push(`/placements/${drive.id}/overview`);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to register placement drive.");
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Button asChild variant="ghost" size="sm" className="text-slate-300">
        <Link href="/placements">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Placement Catalogue
        </Link>
      </Button>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
          Configure Placement Simulation Drive
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Select your target company, role, eligibility credentials, optional resume, and simulation
          schedule before previewing every recruitment round.
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
          Loading configuration options...
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>1. Company &amp; Job Role</CardTitle>
              <CardDescription>
                Each role loads its own topics, aptitude filters, and round thresholds.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="company-select">Target Company</Label>
                <select
                  id="company-select"
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-800 bg-slate-950 px-3 text-sm text-slate-100"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.industry})
                    </option>
                  ))}
                </select>
              </div>

              {companyDetail ? (
                <div className="space-y-2">
                  <Label>Select Role</Label>
                  <RoleSelector
                    roles={companyDetail.roles}
                    selectedRoleId={selectedRoleId}
                    onChange={(rid) => {
                      setSelectedRoleId(rid);
                      setEligibilityResult(null);
                    }}
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>2. Eligibility Check (Practice Override Supported)</CardTitle>
              <CardDescription>
                Missing details mark eligibility as unknown rather than inventing values. You can
                still run practice simulations even when criteria are incomplete or unmet.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="elig-degree">Degree</Label>
                  <Input
                    id="elig-degree"
                    placeholder="e.g. B.Tech"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="elig-branch">Branch</Label>
                  <Input
                    id="elig-branch"
                    placeholder="e.g. CSE"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="elig-year">Graduation Year</Label>
                  <Input
                    id="elig-year"
                    type="number"
                    placeholder="e.g. 2026"
                    value={graduationYear}
                    onChange={(e) => setGraduationYear(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="elig-cgpa">CGPA (out of 10)</Label>
                  <Input
                    id="elig-cgpa"
                    type="number"
                    step="0.01"
                    placeholder="e.g. 8.2"
                    value={cgpa}
                    onChange={(e) => setCgpa(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="elig-backlogs">Active Backlogs</Label>
                  <Input
                    id="elig-backlogs"
                    type="number"
                    min={0}
                    value={activeBacklogs}
                    onChange={(e) => setActiveBacklogs(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="elig-exp">Experience (Years)</Label>
                  <Input
                    id="elig-exp"
                    type="number"
                    step="0.5"
                    min={0}
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="elig-skills">Skills (comma-separated, optional)</Label>
                <Input
                  id="elig-skills"
                  placeholder="Python, SQL, Django, OOP"
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={practiceOverride}
                    onChange={(e) => setPracticeOverride(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  Allow practice simulation even if eligibility criteria are unmet or incomplete
                </label>

                <Button type="button" size="sm" variant="outline" onClick={() => void handleCheckEligibility()}>
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify Eligibility
                </Button>
              </div>

              {eligibilityResult ? (
                <div
                  className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs"
                  data-testid="eligibility-preview"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-100">
                      {eligibilityResult.details.practice_label}
                    </span>
                    <Badge
                      variant={
                        eligibilityResult.eligibility_status === "eligible"
                          ? "success"
                          : eligibilityResult.eligibility_status === "ineligible"
                            ? "warning"
                            : "secondary"
                      }
                      className="capitalize"
                    >
                      {eligibilityResult.eligibility_status}
                    </Badge>
                  </div>
                  {eligibilityResult.details.reasons.length > 0 ? (
                    <ul className="list-disc pl-4 text-amber-200">
                      {eligibilityResult.details.reasons.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  ) : null}
                  {eligibilityResult.details.missing_fields.length > 0 ? (
                    <p className="text-slate-400">
                      Missing profile inputs: {eligibilityResult.details.missing_fields.join(", ")}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>3. Resume &amp; Schedule Mode</CardTitle>
              <CardDescription>
                Choose Accelerated Practice for back-to-back rounds or Multi-Day Simulation for
                realistic timed announcement gates.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="resume-select">Candidate Resume (Optional)</Label>
                  <select
                    id="resume-select"
                    value={selectedResumeId}
                    onChange={(e) => setSelectedResumeId(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-800 bg-slate-950 px-3 text-sm text-slate-100"
                  >
                    <option value="">Role-only simulation (no resume)</option>
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.original_filename}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="schedule-mode">Schedule Mode</Label>
                  <select
                    id="schedule-mode"
                    value={scheduleMode}
                    onChange={(e) => setScheduleMode(e.target.value as ScheduleMode)}
                    className="h-10 w-full rounded-md border border-slate-800 bg-slate-950 px-3 text-sm text-slate-100"
                  >
                    <option value="accelerated_practice">
                      Accelerated Practice (Consecutive Rounds, Instant Results)
                    </option>
                    <option value="multi_day_simulation">
                      Multi-Day Simulation (Timed Schedule &amp; Delayed Results)
                    </option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={allowDuplicateActive}
                  onChange={(e) => setAllowDuplicateActive(e.target.checked)}
                />
                Allow creating another active drive even if one already exists for this company &amp;
                role
              </label>
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSubmitting || !selectedCompanyId || !selectedRoleId}>
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              Register &amp; Preview All Rounds
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function CreatePlacementDrivePage() {
  return (
    <ProtectedRoute>
      <AppShell>
        <Suspense
          fallback={
            <div className="flex items-center gap-2 py-12 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
              Loading drive builder...
            </div>
          }
        >
          <CreatePlacementDriveContent />
        </Suspense>
      </AppShell>
    </ProtectedRoute>
  );
}
