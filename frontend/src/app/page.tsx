"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  Code2,
  Cpu,
  FileSearch,
  HelpCircle,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  Terminal,
  Upload,
} from "lucide-react";

import { BrandLogo } from "@/components/layout/brand-logo";
import { Footer } from "@/components/layout/footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";

const platformModules = [
  {
    title: "AI Conversational Interviews",
    description:
      "Adaptive HR, technical, and behavioral interviews powered by local AI with structured follow-ups grounded in your resume.",
    icon: Sparkles,
    status: "Available Now" as const,
    href: "/interviews/new",
    cta: "Configure interview",
  },
  {
    title: "Resume Intelligence",
    description:
      "Parse PDF and DOCX resumes deterministically, flag image-only PDFs cleanly, and review structured skill-gap insights.",
    icon: FileSearch,
    status: "Available Now" as const,
    href: "/resumes",
    cta: "Manage resumes",
  },
  {
    title: "Real-Time Voice Studio",
    description:
      "Hands-free voice interviews over WebSockets with live progressive speech recognition and natural spoken prompts.",
    icon: Mic,
    status: "Available Now" as const,
    href: "/interviews",
    cta: "Open voice studio",
  },
  {
    title: "AI Evaluation & Reports",
    description:
      "Evidence-based post-interview scoring rubrics, transcript citations, and prioritized weekly improvement plans.",
    icon: Award,
    status: "Available Now" as const,
    href: "/interviews",
    cta: "View reports",
  },
  {
    title: "Company Placement Simulations",
    description:
      "Multi-round company hiring pipelines including Josh Technology Group, IT services, FinTech, and product tracks.",
    icon: Building2,
    status: "Available Now" as const,
    href: "/placements",
    cta: "Explore drives",
  },
  {
    title: "Assessment Integrity & Proctoring",
    description:
      "Consent-first browser focus telemetry, fullscreen monitoring, and local MediaPipe camera vision checks with appeal workflows.",
    icon: ShieldCheck,
    status: "Available Now" as const,
    href: "/interviews",
    cta: "Review options",
  },
  {
    title: "Isolated Code Execution Runner",
    description:
      "DSA coding problems support C, C++, Java, Python, and JS editing plus AI static review; automated test execution awaits Docker setup.",
    icon: Code2,
    status: "Coming Soon" as const,
    href: "/placements",
    cta: "Open coding studio",
  },
];

const workflowSteps = [
  {
    step: "01",
    title: "Upload Your Resume",
    description:
      "Upload PDF or DOCX files to extract verified education, skills, and experience without altering your factual facts.",
    icon: Upload,
  },
  {
    step: "02",
    title: "Practice Dynamic Interviews",
    description:
      "Choose role, difficulty, and interviewer persona for realistic text or hands-free voice interviews grounded in your profile.",
    icon: Mic,
  },
  {
    step: "03",
    title: "Simulate Company Drives",
    description:
      "Complete company-tailored aptitude tests, C output tracing, subjective pseudo-code, DSA problems, and interview rounds in order.",
    icon: Building2,
  },
  {
    step: "04",
    title: "Review Reports & Analytics",
    description:
      "Track real rubric scores, section breakdowns, weak topics, and concrete study recommendations directly from PostgreSQL history.",
    icon: BarChart3,
  },
];

const supportedLanguages = [
  { name: "C (C11)", detail: "Pointer arithmetic & systems DSA starter templates" },
  { name: "C++ (C++17)", detail: "STL-ready templates with stdin/stdout harness" },
  { name: "Java (JDK 17)", detail: "Standard `Main` class template for DSA rounds" },
  { name: "Python 3", detail: "Clean stdin/stdout problem starter boilerplate" },
  { name: "JavaScript (Node)", detail: "Buffered stdin parsing with Node.js compatibility" },
];

const faqs = [
  {
    question: "How does InterviewX AI keep my resumes and interviews private?",
    answer:
      "InterviewX AI Community Edition runs on your own Django backend, PostgreSQL database, and local Ollama + Whisper inference stack. Uploaded resumes stay in private storage with owner-only API checks, and local proctoring vision runs inside your browser without storing raw audio or video streams.",
  },
  {
    question: "Are the company placement simulations officially affiliated with listed companies?",
    answer:
      "No. Every company track — including Josh Technology Group, TCS, Infosys, Zoho, Razorpay, Amazon, and others — is an independent practice simulation modeled from publicly reported candidate experiences and original practice questions.",
  },
  {
    question: "When are camera and microphone permissions requested?",
    answer:
      "Never on signup, login, dashboard, or browse pages. Permissions are requested only inside an interview or proctored assessment pre-flight/start step, and audio-only interviews do not require camera access.",
  },
  {
    question: "Why does automated DSA code execution show as unavailable without Docker?",
    answer:
      "For host security, InterviewX AI never executes student-submitted code directly inside the Django server process. When an isolated Docker runner image is not built or running on the host, the coding studio saves your C/C++/Java/Python/JS code cleanly without fabricating pass/fail results, and you can optionally run AI static complexity review.",
  },
];

export default function LandingPage() {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <BrandLogo href="/" />
          <nav
            aria-label="Landing navigation"
            className="hidden items-center gap-6 text-sm text-muted-foreground md:flex"
          >
            <a href="#features" className="transition-colors hover:text-foreground">
              Features
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-foreground">
              Workflow
            </a>
            <a href="#placements" className="transition-colors hover:text-foreground">
              Placements
            </a>
            <a href="#faq" className="transition-colors hover:text-foreground">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            {!isLoading && isAuthenticated ? (
              <Button asChild size="sm">
                <Link href="/dashboard">
                  Open Dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/register">Get started</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. Balanced Two-Column Hero */}
        <section className="border-b border-border bg-gradient-to-b from-sky-500/5 via-background to-background">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-16">
            <div className="space-y-6 lg:col-span-6">
              <Badge className="gap-1.5 px-3 py-1">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Local-First AI Interview &amp; Placement Studio
              </Badge>
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
                Prepare for technical interviews and{" "}
                <span className="text-sky-600 dark:text-sky-400">campus placements</span> with real
                AI practice.
              </h1>
              <p className="text-base leading-relaxed text-muted-foreground">
                Practice resume-grounded conversational and voice interviews, solve company-level
                aptitude and DSA challenges, and review evidence-backed evaluation reports running on
                your own PostgreSQL and local Ollama stack.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {!isLoading && isAuthenticated ? (
                  <Button asChild size="lg">
                    <Link href="/dashboard">
                      Open Dashboard
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <Button asChild size="lg">
                    <Link href="/register">
                      Get Started Free
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
                <Button asChild variant="outline" size="lg">
                  <a href="#features">Explore Features</a>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-muted-foreground sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="h-4 w-4 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  Local Ollama AI &amp; Whisper Voice
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="h-4 w-4 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  Privacy-First Browser Checks
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="h-4 w-4 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  PostgreSQL &amp; JWT Security
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-border bg-slate-950 p-1.5 shadow-lg">
                <Image
                  src="/images/hero-interview-workspace.svg"
                  alt="InterviewX AI developer interview workspace showing code editor, voice waveform, and rubric scoring"
                  width={800}
                  height={500}
                  priority
                  unoptimized
                  className="aspect-[16/10] w-full rounded-xl object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Platform Capabilities */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="mb-8 max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Platform Capabilities
            </h2>
            <p className="text-sm text-muted-foreground sm:text-base">
              Built end-to-end across Django, PostgreSQL, Next.js, and local AI inference — with
              honest status indicators on every module.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {platformModules.map((mod) => {
              const Icon = mod.icon;
              const isLive = mod.status === "Available Now";
              const targetHref = !isLoading && isAuthenticated ? mod.href : "/register";
              return (
                <Card key={mod.title} className="flex h-full flex-col justify-between">
                  <CardHeader className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60 text-sky-600 dark:text-sky-400">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <Badge variant={isLive ? "success" : "secondary"}>{mod.status}</Badge>
                    </div>
                    <CardTitle className="text-base">{mod.title}</CardTitle>
                    <CardDescription className="text-sm leading-relaxed">
                      {mod.description}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <Link
                      href={targetHref}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 transition-colors hover:underline dark:text-sky-400"
                    >
                      {mod.cta}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* 3. How InterviewX AI Works */}
        <section
          id="how-it-works"
          className="border-y border-border bg-muted/30 py-12 lg:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 max-w-2xl space-y-2">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                How InterviewX AI Works
              </h2>
              <p className="text-sm text-muted-foreground sm:text-base">
                A clear, structured preparation loop from resume upload to multi-round placement
                readiness.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {workflowSteps.map((item) => {
                const Icon = item.icon;
                return (
                  <Card key={item.step} className="h-full">
                    <CardHeader className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">
                          STEP {item.step}
                        </span>
                        <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </div>
                      <CardTitle className="text-base">{item.title}</CardTitle>
                      <CardDescription className="text-xs leading-relaxed">
                        {item.description}
                      </CardDescription>
                    </CardHeader>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4 & 5. Resume Intelligence + Conversational & Voice Interviews */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="h-full">
              <CardHeader className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <FileSearch className="h-4 w-4" aria-hidden="true" />
                  Resume Intelligence &amp; Preparation
                </div>
                <CardTitle className="text-xl">Grounded Profile &amp; Resume Parsing</CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  Upload PDF or DOCX resumes to extract contact details, education, technical
                  skills, and projects deterministically — while keeping factual data strictly
                  separated from AI improvement suggestions.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span>Detects image-only PDFs clearly instead of guessing missing text.</span>
                </p>
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span>Sanitizes extracted content before local AI skill-gap evaluation.</span>
                </p>
              </CardContent>
            </Card>

            <Card className="h-full">
              <CardHeader className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  AI Conversational &amp; Voice Studio
                </div>
                <CardTitle className="text-xl">Adaptive Text &amp; Hands-Free Voice</CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  Switch seamlessly between typed turns and real-time voice interviews. The
                  orchestrator acknowledges, probes, clarifies, or advances topics dynamically based
                  on your actual answers.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span>Configurable Friendly HR, Strict HR, Technical, and Senior Engineer personas.</span>
                </p>
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span>Progressive live transcription with pause/resume and answer recovery.</span>
                </p>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 6 & 7. Company Placement Simulations + DSA Coding Languages */}
        <section
          id="placements"
          className="border-y border-border bg-muted/30 py-12 lg:py-16"
        >
          <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6 lg:px-8">
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <div className="overflow-hidden rounded-2xl border border-border bg-slate-950 p-1.5 shadow-md">
                  <Image
                    src="/images/placement-coding-showcase.svg"
                    alt="Company placement round progression and binary tree DSA problem assessment diagram"
                    width={800}
                    height={500}
                    unoptimized
                    className="aspect-[16/10] w-full rounded-xl object-cover"
                  />
                </div>
              </div>
              <div className="space-y-4 lg:col-span-7">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                  Company-Specific Placement Simulations
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Practice realistic multi-stage hiring tracks — not generic quizzes.
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Simulate role-specific pipelines across 15 companies including{" "}
                  <span className="font-medium text-foreground">Josh Technology Group</span>{" "}
                  (5-, 6-, and 7-stage campus &amp; off-campus tracks covering C output tracing,
                  subjective pseudo-code, DSA coding, and technical/HR interviews), Zoho, Razorpay,
                  TCS, Infosys, Amazon, Microsoft, and more.
                </p>
                <p className="text-xs text-muted-foreground">
                  Independent practice simulations based on publicly reported candidate experiences.
                  Actual company hiring processes may vary.
                </p>
              </div>
            </div>

            <Card>
              <CardHeader className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                    <Terminal className="h-4 w-4" aria-hidden="true" />
                    DSA Coding Studio &amp; Supported Languages
                  </div>
                  <Badge variant="outline">Docker Sandbox Optional</Badge>
                </div>
                <CardTitle className="text-lg">Multi-Language Problem Environment</CardTitle>
                <CardDescription>
                  Write solutions with starter templates, constraints, input/output specs, and AI
                  static complexity feedback. Automated runtime test execution runs only inside an
                  isolated Docker container when enabled on the host.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {supportedLanguages.map((lang) => (
                    <div
                      key={lang.name}
                      className="rounded-lg border border-border bg-muted/40 p-3"
                    >
                      <p className="text-sm font-semibold text-foreground">{lang.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{lang.detail}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 8, 9, 10, 11. Evaluation, Proctoring, Analytics, Security */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <Award className="h-4 w-4" aria-hidden="true" />
                  AI Evaluation &amp; Performance Reports
                </div>
                <CardTitle className="text-lg">Evidence-Backed Rubrics</CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  Every answer is evaluated independently against its question context using
                  transcript evidence, generating strengths, weak areas, and practical next drills.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card>
              <CardHeader className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Assessment Integrity &amp; Camera Vision
                </div>
                <CardTitle className="text-lg">Consent-First Local Proctoring</CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  Uses in-browser MediaPipe FaceLandmarker (`face_absent`, `multiple_faces`,
                  head-pose) and fullscreen/focus signals with explicit candidate consent and appeal
                  reviews.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card>
              <CardHeader className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                  Dashboard &amp; Progress Analytics
                </div>
                <CardTitle className="text-lg">Real Workspace Telemetry</CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  Follow your actual resume extraction readiness, completed interview scores,
                  placement round progression, and rubric trends without artificial charts.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card>
              <CardHeader className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Privacy &amp; Local-First Security
                </div>
                <CardTitle className="text-lg">Zero Cloud Lock-In Architecture</CardTitle>
                <CardDescription className="text-sm leading-relaxed">
                  Short-lived JWT tokens in memory, HttpOnly refresh cookies, owner-scoped object
                  APIs, and local Ollama (`qwen3:4b`) processing keep candidate data under your
                  control.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </section>

        {/* 12. FAQ */}
        <section id="faq" className="border-t border-border bg-muted/30 py-12 lg:py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 space-y-2 text-center">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                <HelpCircle className="h-4 w-4" aria-hidden="true" />
                Frequently Asked Questions
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Common Student Questions
              </h2>
            </div>
            <div className="space-y-3">
              {faqs.map((item) => (
                <details
                  key={item.question}
                  className="group rounded-xl border border-border bg-card p-4 text-sm shadow-sm"
                >
                  <summary className="cursor-pointer list-none font-medium text-foreground">
                    <span className="flex items-center justify-between gap-4">
                      <span>{item.question}</span>
                      <Cpu
                        className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
                        aria-hidden="true"
                      />
                    </span>
                  </summary>
                  <p className="mt-3 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 13. Final CTA */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <Card className="bg-gradient-to-r from-sky-500/10 via-card to-emerald-500/10">
            <CardContent className="flex flex-col items-start justify-between gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
              <div className="space-y-2">
                <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Ready to run your next practice interview or placement drive?
                </h2>
                <p className="max-w-xl text-sm text-muted-foreground">
                  Create a local account or open your workspace to test resume parsing, voice
                  interviews, and multi-round company simulations.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href={!isLoading && isAuthenticated ? "/dashboard" : "/register"}>
                    {!isLoading && isAuthenticated ? "Open Dashboard" : "Get Started"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/placements">Browse Companies</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>

      <Footer />
    </div>
  );
}
