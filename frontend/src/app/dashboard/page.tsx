"use client";

import Link from "next/link";
import {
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

const upcomingModules = [
  {
    title: "AI Conversational Interviews",
    description:
      "Interactive HR and technical interviews with live voice, two-way transcription, and adaptive probing.",
    icon: Mic,
  },
  {
    title: "Resume Intelligence & Analysis",
    description:
      "Automated resume parsing, keyword alignment, and targeted interview question generation.",
    icon: FileSearch,
  },
  {
    title: "Company Placement Simulation",
    description:
      "Multi-round company-specific placement pipelines with answer evaluation and improvement reports.",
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

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-8">
          <section className="flex flex-col gap-4 rounded-xl border border-slate-800/90 bg-slate-900/60 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Badge variant="success">Account Active</Badge>
                <Badge variant="secondary">Phase 1 Foundation</Badge>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
                Welcome back, {user?.full_name}
              </h1>
              <p className="text-sm text-slate-400">
                Your InterviewX AI workspace is ready. Keep your candidate profile updated for
                upcoming AI interview modules.
              </p>
            </div>
            <Button asChild className="shrink-0">
              <Link href="/profile">Edit Profile</Link>
            </Button>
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
                  <Link href="/profile">Manage</Link>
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

            <Card className="bg-slate-900/60">
              <CardHeader>
                <div className="flex items-center gap-2 text-sky-400">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    Platform Overview
                  </span>
                </div>
                <CardTitle className="text-lg">InterviewX AI</CardTitle>
                <CardDescription>
                  Phase 1 establishes your verified identity, profile storage, and session security.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-slate-300">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-2">
                  <p className="font-medium text-slate-100">What is active in Phase 1</p>
                  <ul className="space-y-1.5 text-xs text-slate-400 list-disc pl-4">
                    <li>Email &amp; password authentication with JWT access tokens</li>
                    <li>HttpOnly refresh token rotation and logout revocation</li>
                    <li>Protected dashboard and persistent user profile</li>
                  </ul>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-1">
                  <p className="text-xs text-slate-400">Last Login</p>
                  <p className="font-medium text-slate-100">{formatDate(user?.last_login)}</p>
                </div>
              </CardContent>
            </Card>
          </div>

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

            <div className="grid gap-4 sm:grid-cols-2">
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
                      <Badge variant="secondary" className="gap-1">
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
