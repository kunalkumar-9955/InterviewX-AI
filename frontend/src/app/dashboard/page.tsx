"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  FileSearch,
  GraduationCap,
  Lock,
  Mail,
  Mic,
  Phone,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/use-auth";
import { interviewService } from "@/services/interview.service";
import { resumeService } from "@/services/resume.service";
import { saasService } from "@/services/saas.service";
import type { CandidateAnalyticsData, UserEntitlement } from "@/types/saas";
import { CandidateRubricTrendChart } from "@/components/analytics/saas-charts";

const upcomingModules = [
  {
    title: "Real-Time Voice & Video",
    description:
      "Live audio-video interviews with two-way speech transcription and adaptive voice interaction.",
    icon: Mic,
  },
  {
    title: "Company Placement Simulation",
    description:
      "Multi-round company-specific placement pipelines with weighted rubrics and readiness reports.",
    icon: Building2,
  },
  {
    title: "Secure Assessment & Proctoring",
    description:
      "Browser-level assessment safeguards and audio-video proctoring for verified mock evaluations.",
    icon: ShieldAlert,
  },
];

function formatDate(iso?: string | null): string {
  if (!iso) return "Not recorded yet";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Not recorded yet";
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function DashboardPage() {
  const { user } = useAuth();
  const profile = user?.profile;
  const [resumeCount, setResumeCount] = useState<number | null>(null);
  const [interviewCount, setInterviewCount] = useState<number | null>(null);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [analytics, setAnalytics] = useState<CandidateAnalyticsData | null>(null);

  useEffect(() => {
    let active = true;
    resumeService
      .listResumes()
      .then((items) => {
        if (active) setResumeCount(items.length);
      })
      .catch(() => {
        if (active) setResumeCount(null);
      });
    interviewService
      .listSessions()
      .then((items) => {
        if (active) setInterviewCount(items.length);
      })
      .catch(() => {
        if (active) setInterviewCount(null);
      });
    if (typeof saasService?.getMySubscription === "function") {
      saasService
        .getMySubscription()
        .then((res) => {
          if (active) setEntitlement(res.entitlement);
        })
        .catch(() => {
          // ignore unmocked test cases
        });
    }
    if (typeof saasService?.getCandidateAnalytics === "function") {
      saasService
        .getCandidateAnalytics()
        .then((res) => {
          if (active) setAnalytics(res);
        })
        .catch(() => {
          // ignore unmocked test cases
        });
    }
    return () => {
      active = false;
    };
  }, []);

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-8">
          <section className="flex flex-col gap-4 rounded-xl border border-slate-800/90 bg-slate-900/60 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Badge variant="success">Account Active</Badge>
                <Badge variant="secondary">Phase 8: Production SaaS Platform</Badge>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
                Welcome back, {user?.full_name}
              </h1>
              <p className="text-sm text-slate-400">
                Upload resumes, configure dynamic AI interviews, and simulate multi-round company
                placement drives.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button asChild variant="outline">
                <Link href="/resumes">Manage Resumes</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/placements">Placement Drives</Link>
              </Button>
              <Button asChild>
                <Link href="/interviews/new">Start AI Interview</Link>
              </Button>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="bg-slate-900/60 lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Your Profile Summary</CardTitle>
                  <CardDescription>
                    Live account and candidate details stored in InterviewX AI.
                  </CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/profile">Edit Profile</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex items-start gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
                    <UserCheck className="mt-0.5 h-4 w-4 text-sky-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Full Name</p>
                      <p className="truncate text-sm font-medium text-slate-100">
                        {user?.full_name}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
                    <Mail className="mt-0.5 h-4 w-4 text-sky-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Email</p>
                      <p className="truncate text-sm font-medium text-slate-100">{user?.email}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
                    <Briefcase className="mt-0.5 h-4 w-4 text-sky-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Current Role</p>
                      <p className="truncate text-sm font-medium text-slate-100">
                        {profile?.current_role || "Not specified yet"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
                    <GraduationCap className="mt-0.5 h-4 w-4 text-sky-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Education</p>
                      <p className="truncate text-sm font-medium text-slate-100">
                        {profile?.education || "Not specified yet"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
                    <Phone className="mt-0.5 h-4 w-4 text-sky-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Phone Number</p>
                      <p className="truncate text-sm font-medium text-slate-100">
                        {profile?.phone_number || "Not specified yet"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
                    <Calendar className="mt-0.5 h-4 w-4 text-sky-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Member Since</p>
                      <p className="truncate text-sm font-medium text-slate-100">
                        {formatDate(user?.date_joined)}
                      </p>
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-slate-400">
                    Candidate Bio
                  </p>
                  <p className="text-sm leading-relaxed text-slate-300">
                    {profile?.bio ||
                      "No bio added yet. Visit your Profile page to add a summary of your experience and target roles."}
                  </p>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card className="bg-slate-900/60">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sky-400">
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs font-semibold uppercase tracking-wider">
                        AI Interview Engine
                      </span>
                    </div>
                    <Badge variant="success">Available Now</Badge>
                  </div>
                  <CardTitle className="text-lg">Dynamic Interviews</CardTitle>
                  <CardDescription>
                    Practice adaptive HR, technical, and behavioral interviews with AI personas.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-slate-300">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-1">
                    <p className="text-xs text-slate-400">Interview Sessions</p>
                    <p className="text-2xl font-semibold text-slate-100">
                      {interviewCount !== null ? interviewCount : "—"}
                    </p>
                  </div>
                  <Button asChild className="w-full">
                    <Link href="/interviews">
                      Open Interview Hub
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>

              <Card className="bg-slate-900/60">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sky-400">
                      <FileSearch className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs font-semibold uppercase tracking-wider">
                        Resume Intelligence
                      </span>
                    </div>
                    <Badge variant="success">Available Now</Badge>
                  </div>
                  <CardTitle className="text-lg">Your Resumes</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-slate-300">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-1">
                    <p className="text-xs text-slate-400">Uploaded Resumes</p>
                    <p className="text-2xl font-semibold text-slate-100">
                      {resumeCount !== null ? resumeCount : "—"}
                    </p>
                  </div>
                  <Button asChild variant="outline" className="w-full">
                    <Link href="/resumes">
                      Open Resume Management
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>

              <Card className="bg-slate-900/60">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                      Subscription &amp; Quotas
                    </span>
                    <Badge variant="secondary">{entitlement?.plan?.name || "Free Starter"}</Badge>
                  </div>
                  <CardTitle className="text-lg">Monthly Allowance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-slate-300">
                  {entitlement?.quotas ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
                        <p className="text-slate-400">Interviews</p>
                        <p className="text-sm font-semibold text-slate-100">
                          {entitlement.quotas.interviews.used}/{entitlement.quotas.interviews.limit}
                        </p>
                      </div>
                      <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
                        <p className="text-slate-400">Resumes</p>
                        <p className="text-sm font-semibold text-slate-100">
                          {entitlement.quotas.resumes.used}/{entitlement.quotas.resumes.limit}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-400">View monthly quotas, plans, and usage ledger.</p>
                  )}
                  <Button asChild variant="outline" className="w-full">
                    <Link href="/billing">Manage Plan &amp; Usage</Link>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>

          {analytics && Object.keys(analytics.rubric_trends || {}).length > 0 ? (
            <section className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-100">
                  Performance Progress by Scoring Rubric
                </h2>
                <p className="text-xs text-slate-400">{analytics.compatibility_note}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {Object.entries(analytics.rubric_trends).map(([rubric, points]) => (
                  <Card key={rubric} className="bg-slate-900/60">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm uppercase tracking-wider text-sky-300">
                        Rubric: {rubric}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <CandidateRubricTrendChart data={points} rubricLabel={rubric} />
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          ) : null}

          <section className="space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-100">
                  Upcoming Modules
                </h2>
                <p className="text-sm text-slate-400">
                  Planned capabilities scheduled for upcoming phases of InterviewX AI.
                </p>
              </div>
              <Badge variant="outline" className="w-fit">
                Coming Soon
              </Badge>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {upcomingModules.map((item) => {
                const Icon = item.icon;
                return (
                  <Card key={item.title} className="border-dashed border-slate-800 bg-slate-900/40">
                    <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-400">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <CardTitle className="text-base text-slate-200">{item.title}</CardTitle>
                      </div>
                      <Badge variant="secondary" className="gap-1 shrink-0">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Coming Soon
                      </Badge>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-slate-400">{item.description}</p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
