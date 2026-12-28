"use client";

import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FileSearch,
  Mic,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { BrandLogo } from "@/components/layout/brand-logo";
import { Footer } from "@/components/layout/footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";

const platformModules = [
  {
    title: "AI Conversational Interviews",
    description:
      "Structured HR and technical interview sessions with adaptive follow-up questions tailored to your background.",
    icon: Mic,
    phase: "Upcoming",
  },
  {
    title: "Resume Intelligence",
    description:
      "Automated parsing and role-alignment analysis to highlight skill gaps before you step into an interview.",
    icon: FileSearch,
    phase: "Upcoming",
  },
  {
    title: "Company Placement Simulations",
    description:
      "Multi-round recruitment tracks modeled on real-world hiring pipelines across engineering and product roles.",
    icon: Building2,
    phase: "Upcoming",
  },
  {
    title: "Verified Account & Security Core",
    description:
      "Production-grade authentication, HttpOnly refresh token rotation, and persistent candidate profiles.",
    icon: ShieldCheck,
    phase: "Available Now",
  },
];

export default function LandingPage() {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo href="/" />
          <nav aria-label="Landing navigation" className="flex items-center gap-3">
            {!isLoading && isAuthenticated ? (
              <Button asChild size="sm">
                <Link href="/dashboard">
                  Open Dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="text-slate-300">
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/register">Get started</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-slate-800/70 bg-gradient-to-b from-slate-900/60 via-slate-950 to-slate-950">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
            <div className="max-w-3xl space-y-6">
              <Badge className="gap-1.5 px-3 py-1">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Phase 1 Foundation Live
              </Badge>
              <h1 className="text-4xl font-semibold tracking-tight text-slate-50 sm:text-5xl">
                Prepare for modern technical &amp; HR hiring with{" "}
                <span className="text-sky-400">InterviewX AI</span>.
              </h1>
              <p className="text-lg leading-relaxed text-slate-300">
                InterviewX AI is an AI-powered interview preparation and company-based recruitment
                simulation platform. Create your candidate workspace today and configure your
                profile ahead of upcoming interview simulation modules.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                {!isLoading && isAuthenticated ? (
                  <Button asChild size="lg">
                    <Link href="/dashboard">
                      Go to your Dashboard
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <>
                    <Button asChild size="lg">
                      <Link href="/register">
                        Create free account
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="lg">
                      <Link href="/login">Sign in to workspace</Link>
                    </Button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-6 pt-4 text-sm text-slate-400">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  Secure JWT &amp; HttpOnly session architecture
                </span>
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  Persistent PostgreSQL candidate profiles
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="mb-10 max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-100 sm:text-3xl">
              Platform Architecture &amp; Modules
            </h2>
            <p className="text-sm text-slate-400 sm:text-base">
              Built as a modular foundation so candidate authentication, profile management, and
              future AI interview engines work seamlessly together.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {platformModules.map((mod) => {
              const Icon = mod.icon;
              const isLive = mod.phase === "Available Now";
              return (
                <Card key={mod.title} className="bg-slate-900/60">
                  <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-sky-400">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <CardTitle className="text-base">{mod.title}</CardTitle>
                    </div>
                    <Badge variant={isLive ? "success" : "secondary"}>{mod.phase}</Badge>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-sm leading-relaxed text-slate-400">
                      {mod.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
