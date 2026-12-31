"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Code2,
  FileSearch,
  GraduationCap,
  Mail,
  Mic,
  Phone,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";

import { CandidateRubricTrendChart } from "@/components/analytics/saas-charts";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/use-auth";
import { interviewService } from "@/services/interview.service";
import { placementsService } from "@/services/placements.service";
import { resumeService } from "@/services/resume.service";
import { saasService } from "@/services/saas.service";
import type { InterviewSessionSummary } from "@/types/interview";
import type { PlacementDriveSummary, PlacementHistorySummary } from "@/types/placements";
import type { ResumeSummary } from "@/types/resume";
import type { CandidateAnalyticsData, UserEntitlement } from "@/types/saas";

const workspaceCapabilities = [
  {
    title: "Real-Time Voice Studio",
    description:
      "Live microphone interviews with progressive transcription, voice activity detection, and natural TTS speech.",
    status: "Available Now" as const,
    href: "/interviews/new",
    cta: "Start voice interview",
    icon: Mic,
  },
  {
    title: "Company Placement Simulation",
    description:
      "Multi-round company placement drives including Josh Technology Group, aptitude tests, DSA coding, and AI interviews.",
    status: "Available Now" as const,
    href: "/placements",
    cta: "Browse drives",
    icon: Building2,
  },
  {
    title: "Assessment Integrity & Proctoring",
    description:
      "Consent-first fullscreen, browser focus, and local camera face checks with transparent review appeals.",
    status: "Available Now" as const,
    href: "/interviews",
    cta: "Review options",
    icon: ShieldCheck,
  },
  {
    title: "Isolated Code Execution Runner",
    description:
      "Coding assessments save C/C++/Java/Python/JS code cleanly; containerized test execution awaits external Docker setup.",
    status: "Coming Soon" as const,
    href: "/placements",
    cta: "View placement tests",
    icon: Code2,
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
  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [resumesLoaded, setResumesLoaded] = useState(false);
  const [interviews, setInterviews] = useState<InterviewSessionSummary[]>([]);
  const [interviewsLoaded, setInterviewsLoaded] = useState(false);
  const [drives, setDrives] = useState<PlacementDriveSummary[]>([]);
  const [placementSummary, setPlacementSummary] = useState<PlacementHistorySummary | null>(null);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [analytics, setAnalytics] = useState<CandidateAnalyticsData | null>(null);

  useEffect(() => {
    let active = true;
    resumeService
      .listResumes()
      .then((items) => {
        if (active) {
          setResumes(items);
          setResumesLoaded(true);
        }
      })
      .catch(() => {
        if (active) setResumesLoaded(false);
      });

    interviewService
      .listSessions()
      .then((items) => {
        if (active) {
          setInterviews(items);
          setInterviewsLoaded(true);
        }
      })
      .catch(() => {
        if (active) setInterviewsLoaded(false);
      });

    if (typeof placementsService?.getHistory === "function") {
      placementsService
        .getHistory()
        .then((res) => {
          if (active) {
            setDrives(res.drives || []);
            setPlacementSummary(res.summary || null);
          }
        })
        .catch(() => {
          // ignore unmocked test cases
        });
    }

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

  const completedInterviews = interviews.filter((s) => s.status === "completed");
  const latestResume = resumes[0] ?? null;

  const rubricTrendEntries = Object.entries(analytics?.rubric_trends || {});
  const recentScores = rubricTrendEntries.flatMap(([, pts]) =>
    pts.map((p) => Number(p.overall_score)).filter((n) => Number.isFinite(n))
  );
  const avgRubricScore =
    recentScores.length > 0
      ? Math.round((recentScores.reduce((a, b) => a + b, 0) / recentScores.length) * 10) / 10
      : null;

  // Deterministic next-step recommendations grounded in real user state
  const nextActions: Array<{ title: string; detail: string; href: string; cta: string }> = [];
  if (resumesLoaded && resumes.length === 0) {
    nextActions.push({
      title: "Upload your resume for grounded interviews",
      detail: "Extract verified skills and projects so AI questions tailor directly to your background.",
      href: "/resumes",
      cta: "Upload Resume",
    });
  }
  if (interviewsLoaded && completedInterviews.length === 0) {
    nextActions.push({
      title: "Complete your first AI interview",
      detail: "Run a quick text or voice interview to generate your baseline rubric evaluation report.",
      href: "/interviews/new",
      cta: "Start Interview",
    });
  }
  if (placementSummary && placementSummary.total_drives === 0) {
    nextActions.push({
      title: "Try a company placement drive simulation",
      detail: "Practice Josh Technology Group, TCS, Infosys, Zoho, or Razorpay multi-stage pipelines.",
      href: "/placements",
      cta: "Explore Companies",
    });
  } else if (drives.some((d) => d.status === "in_progress" || d.status === "ready")) {
    const activeDrive = drives.find((d) => d.status === "in_progress" || d.status === "ready");
    if (activeDrive) {
      nextActions.push({
        title: `Continue ${activeDrive.company_name} drive`,
        detail: `${activeDrive.role_title} • Round ${activeDrive.current_round_number}`,
        href: `/placements/${activeDrive.id}/overview`,
        cta: "Resume Drive",
      });
    }
  }
  if (nextActions.length === 0) {
    nextActions.push({
      title: "Practice another interview track or placement round",
      detail: "Review completed feedback reports or launch a harder difficulty simulation.",
      href: "/interviews/new",
      cta: "Configure Session",
    });
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-6">
          {/* Welcome Header */}
          <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">Account Active</Badge>
                <Badge variant="secondary">
                  {entitlement?.plan?.name || "Community Edition"}
                </Badge>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Welcome back, {user?.full_name}
              </h1>
              <p className="text-sm text-muted-foreground">
                Track your real resume readiness, AI interviews, placement progress, and evaluation
                trends.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/resumes">Manage Resumes</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/placements">Placement Drives</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/interviews/new">Start AI Interview</Link>
              </Button>
            </div>
          </section>

          {/* 4-Column Real Workspace Snapshot */}
          <section aria-label="Workspace summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Resume Intelligence</span>
                  <FileSearch className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                </div>
                <CardTitle className="text-2xl">
                  {resumesLoaded ? resumes.length : "—"}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {latestResume
                  ? `Latest: ${latestResume.original_filename} (${latestResume.processing_status})`
                  : "No resumes uploaded yet"}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Interview Sessions</span>
                  <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                </div>
                <CardTitle className="text-2xl">
                  {interviewsLoaded ? interviews.length : "—"}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {interviewsLoaded
                  ? `${completedInterviews.length} completed session(s)`
                  : "Session history synced"}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Placement Drives</span>
                  <Building2 className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                </div>
                <CardTitle className="text-2xl">
                  {placementSummary !== null ? placementSummary.total_drives : "—"}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {placementSummary !== null
                  ? `${placementSummary.completed_drives} completed • ${placementSummary.simulated_selections} cleared`
                  : "Browse 15 company tracks"}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Evaluation Average</span>
                  <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                </div>
                <CardTitle className="text-2xl">
                  {avgRubricScore !== null
                    ? `${avgRubricScore}%`
                    : placementSummary?.average_overall_percentage !== null &&
                        placementSummary?.average_overall_percentage !== undefined
                      ? `${placementSummary.average_overall_percentage}%`
                      : "—"}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {entitlement?.quotas
                  ? `Quotas: ${entitlement.quotas.interviews.used}/${entitlement.quotas.interviews.limit} interviews`
                  : "Recorded from completed evaluations"}
              </CardContent>
            </Card>
          </section>

          {/* Recommended Next Actions */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Recommended Next Actions</CardTitle>
                  <CardDescription className="text-xs">
                    Based directly on your current resumes, interviews, and placement drives.
                  </CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/billing">Plan &amp; Usage</Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              {nextActions.slice(0, 2).map((act) => (
                <div
                  key={act.title}
                  className="flex min-w-0 flex-col items-start justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3.5 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 w-full space-y-0.5">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                        aria-hidden="true"
                      />
                      <span className="truncate">{act.title}</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{act.detail}</p>
                  </div>
                  <Button asChild size="sm" variant="secondary" className="shrink-0">
                    <Link href={act.href}>{act.cta}</Link>
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Real Activity: Recent Interviews + Placement Progress */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="flex flex-col justify-between">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">Recent Interview History</CardTitle>
                  <CardDescription className="text-xs">
                    Latest conversational &amp; voice sessions in PostgreSQL.
                  </CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/interviews">View All</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {interviews.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                    No interviews recorded yet. Start an interview session to receive rubric scores
                    and feedback.
                  </div>
                ) : (
                  interviews.slice(0, 4).map((sess) => (
                    <div
                      key={sess.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{sess.target_role}</p>
                        <p className="text-muted-foreground">
                          {sess.interview_type} &bull; {formatDate(sess.created_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant={sess.status === "completed" ? "success" : "secondary"}>
                          {sess.status}
                        </Badge>
                        <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-xs">
                          <Link
                            href={
                              sess.status === "completed"
                                ? `/interviews/${sess.id}/results`
                                : `/interviews/${sess.id}`
                            }
                          >
                            {sess.status === "completed" ? "Results" : "Open"}
                          </Link>
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="flex flex-col justify-between">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle className="text-base">Recent Placement Progress</CardTitle>
                  <CardDescription className="text-xs">
                    Company simulation drives and round outcomes.
                  </CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/placements">All Drives</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {drives.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                    No company placement drives started yet. Explore Josh Technology Group, TCS,
                    Zoho, Razorpay, and more.
                  </div>
                ) : (
                  drives.slice(0, 4).map((drive) => (
                    <div
                      key={drive.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {drive.company_name} &mdash; {drive.role_title}
                        </p>
                        <p className="text-muted-foreground">
                          Round {drive.current_round_number} &bull;{" "}
                          {drive.final_outcome.replace(/_/g, " ")}
                        </p>
                      </div>
                      <Button asChild size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs">
                        <Link href={`/placements/${drive.id}/overview`}>Overview</Link>
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Rubric Charts (Only Rendered When Real Scored Data Exists) */}
          {analytics && rubricTrendEntries.length > 0 ? (
            <section className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  Performance Progress by Scoring Rubric
                </h2>
                <p className="text-xs text-muted-foreground">{analytics.compatibility_note}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {rubricTrendEntries.map(([rubric, points]) => (
                  <Card key={rubric}>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm uppercase tracking-wider text-sky-600 dark:text-sky-300">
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

          {/* Candidate Profile Summary */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base">Your Profile Summary</CardTitle>
                <CardDescription className="text-xs">
                  Account and candidate background stored in InterviewX AI.
                </CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/profile">Edit Profile</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="flex items-start gap-3">
                  <UserCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Full Name</dt>
                    <dd className="truncate text-sm font-medium text-foreground">
                      {user?.full_name}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Mail
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Email</dt>
                    <dd className="truncate text-sm font-medium text-foreground">{user?.email}</dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Briefcase
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Current Role</dt>
                    <dd className="truncate text-sm font-medium text-foreground">
                      {profile?.current_role || "Not specified yet"}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <GraduationCap
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Education</dt>
                    <dd className="truncate text-sm font-medium text-foreground">
                      {profile?.education || "Not specified yet"}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Phone Number</dt>
                    <dd className="truncate text-sm font-medium text-foreground">
                      {profile?.phone_number || "Not specified yet"}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Calendar
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Member Since</dt>
                    <dd className="truncate text-sm font-medium text-foreground">
                      {formatDate(user?.date_joined)}
                    </dd>
                  </div>
                </div>
              </dl>

              <Separator />

              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Candidate Bio
                </p>
                <p className="text-sm leading-relaxed text-foreground/90">
                  {profile?.bio ||
                    "No bio added yet. Visit your Profile page to add a summary of your experience and target roles."}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Platform Capabilities */}
          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-foreground">
                Platform Capabilities
              </h2>
              <p className="text-sm text-muted-foreground">
                Core modules ready in your workspace, plus planned sandbox extensions.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {workspaceCapabilities.map((item) => {
                const Icon = item.icon;
                const isLive = item.status === "Available Now";
                return (
                  <Card key={item.title} className="flex h-full flex-col justify-between">
                    <CardHeader className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60 text-sky-600 dark:text-sky-400">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <Badge variant={isLive ? "success" : "secondary"}>{item.status}</Badge>
                      </div>
                      <CardTitle className="text-base">{item.title}</CardTitle>
                      <CardDescription className="text-xs leading-relaxed">
                        {item.description}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <Link
                        href={item.href}
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                      >
                        {item.cta}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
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
