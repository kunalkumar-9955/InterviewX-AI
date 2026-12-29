"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import {
  INTERVIEW_TYPE_LABELS,
  PERSONA_LABELS,
} from "@/components/interviews/interview-badges";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { extractApiError } from "@/lib/api-client";
import { requestInterviewFullscreen, unlockSharedAudioOutput } from "@/lib/interview-media";
import { cn } from "@/lib/utils";
import { interviewService } from "@/services/interview.service";
import { resumeService } from "@/services/resume.service";
import type {
  DifficultyLevel,
  ExperienceLevel,
  InterviewPersona,
  InterviewType,
} from "@/types/interview";
import type { ResumeSummary } from "@/types/resume";

const INTERVIEW_TYPES: { value: InterviewType; label: string; desc: string }[] = [
  { value: "technical", label: "Technical", desc: "Concepts, debugging, architecture & projects" },
  { value: "hr", label: "HR", desc: "Motivation, alignment, ownership & culture" },
  { value: "behavioral", label: "Behavioral", desc: "Situational judgment & past experiences" },
  { value: "mixed", label: "Mixed", desc: "Balanced technical depth & behavioral prompts" },
];

const PERSONAS: { value: InterviewPersona; label: string; desc: string }[] = [
  {
    value: "technical_interviewer",
    label: "Technical Interviewer",
    desc: "Analytical, precise, probes fundamentals and edge cases",
  },
  {
    value: "senior_engineer",
    label: "Senior Engineer",
    desc: "Pragmatic, systems-oriented, focuses on trade-offs & reliability",
  },
  {
    value: "friendly_hr",
    label: "Friendly HR",
    desc: "Warm, conversational, explores motivation and collaboration",
  },
  {
    value: "strict_hr",
    label: "Strict HR",
    desc: "Direct, concise, expects concrete outcomes and accountability",
  },
];

export default function NewInterviewPage() {
  const router = useRouter();
  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [loadingResumes, setLoadingResumes] = useState(true);

  const [selectedResumeId, setSelectedResumeId] = useState<string>("");
  const [interviewType, setInterviewType] = useState<InterviewType>("technical");
  const [persona, setPersona] = useState<InterviewPersona>("technical_interviewer");
  const [targetRole, setTargetRole] = useState("Backend Engineer");
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("entry");
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("medium");
  const [focusTopicsInput, setFocusTopicsInput] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitAction, setSubmitAction] = useState<"start" | "draft" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    resumeService
      .listResumes()
      .then((items) => {
        if (!active) return;
        const completed = items.filter((r) => r.processing_status === "completed");
        setResumes(completed);
        if (completed.length > 0) {
          setSelectedResumeId(completed[0].id);
        }
      })
      .catch(() => {
        if (active) setResumes([]);
      })
      .finally(() => {
        if (active) setLoadingResumes(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const focusTopics = focusTopicsInput
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const selectedResume = resumes.find((r) => r.id === selectedResumeId) ?? null;

  async function handleCreate(startImmediately: boolean) {
    setErrorMessage(null);
    if (targetRole.trim().length < 2) {
      setErrorMessage("Please enter a target job role (at least 2 characters).");
      return;
    }

    if (startImmediately) {
      // Unlock audio and trigger fullscreen synchronously inside the user interaction
      unlockSharedAudioOutput();
      void requestInterviewFullscreen();
    }

    setIsSubmitting(true);
    setSubmitAction(startImmediately ? "start" : "draft");

    try {
      const created = await interviewService.createSession({
        interview_type: interviewType,
        persona,
        target_role: targetRole.trim(),
        experience_level: experienceLevel,
        duration_minutes: durationMinutes,
        difficulty,
        focus_topics: focusTopics,
        resume_id: selectedResumeId || null,
      });

      if (startImmediately) {
        try {
          await interviewService.startSession(created.id);
          toast.success("Interview started!");
        } catch (startErr) {
          const { message } = extractApiError(
            startErr,
            "Interview created as draft, but AI failed to start."
          );
          toast.error(message);
        }
      } else {
        toast.success("Interview configuration saved as draft.");
      }

      router.push(`/interviews/${created.id}`);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to create interview session.");
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
      setSubmitAction(null);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex items-center justify-between">
            <Button asChild variant="ghost" size="sm" className="text-slate-300">
              <Link href="/interviews">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Interviews
              </Link>
            </Button>
          </div>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
              Configure AI Interview
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Select a parsed resume, choose an interviewer persona, and tailor the session
              parameters.
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>1. Select Candidate Resume</CardTitle>
              <CardDescription>
                Attach a processed resume so questions reference your actual skills and projects.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {loadingResumes ? (
                <div className="flex items-center gap-2 text-sm text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-400" aria-hidden="true" />
                  Loading your parsed resumes...
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {resumes.map((resume) => {
                    const selected = selectedResumeId === resume.id;
                    return (
                      <button
                        key={resume.id}
                        type="button"
                        onClick={() => setSelectedResumeId(resume.id)}
                        className={cn(
                          "flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors",
                          selected
                            ? "border-sky-500 bg-sky-500/10"
                            : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                        )}
                      >
                        <FileText
                          className="mt-0.5 h-4 w-4 shrink-0 text-sky-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-100">
                            {resume.original_filename}
                          </p>
                          <p className="text-xs text-slate-400">
                            {resume.file_type.toUpperCase()} &bull; Extracted
                          </p>
                        </div>
                        {selected ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-400" />
                        ) : null}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedResumeId("")}
                    className={cn(
                      "flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors",
                      selectedResumeId === ""
                        ? "border-sky-500 bg-sky-500/10"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                    )}
                  >
                    <Sparkles
                      className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-slate-100">
                        Proceed without resume
                      </p>
                      <p className="text-xs text-slate-400">
                        Base questions purely on target role and focus topics
                      </p>
                    </div>
                  </button>
                </div>
              )}
              {resumes.length === 0 && !loadingResumes ? (
                <p className="text-xs text-slate-400">
                  No extracted resumes found. You can{" "}
                  <Link href="/resumes" className="text-sky-400 hover:underline">
                    upload a resume
                  </Link>{" "}
                  first or proceed with role-only configuration.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>2. Interview Configuration</CardTitle>
              <CardDescription>
                Choose the interview format, interviewer persona, role, and difficulty.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2.5">
                <Label>Interview Type</Label>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {INTERVIEW_TYPES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setInterviewType(item.value)}
                      className={cn(
                        "rounded-lg border p-3 text-left transition-colors",
                        interviewType === item.value
                          ? "border-sky-500 bg-sky-500/10"
                          : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                      )}
                    >
                      <p className="text-sm font-medium text-slate-100">{item.label}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{item.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <Label>Interviewer Persona</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {PERSONAS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setPersona(item.value)}
                      className={cn(
                        "rounded-lg border p-3 text-left transition-colors",
                        persona === item.value
                          ? "border-sky-500 bg-sky-500/10"
                          : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                      )}
                    >
                      <p className="text-sm font-medium text-slate-100">{item.label}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{item.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="target_role">Target Job Role</Label>
                  <Input
                    id="target_role"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="e.g. Backend Engineer, Full-Stack Developer"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="experience_level">Experience Level</Label>
                  <select
                    id="experience_level"
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                    className="flex h-10 w-full rounded-md border border-input bg-slate-950/60 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="intern">Intern</option>
                    <option value="entry">Entry Level</option>
                    <option value="mid">Mid Level</option>
                    <option value="senior">Senior</option>
                    <option value="lead">Lead / Staff</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="duration_minutes">Duration</Label>
                  <select
                    id="duration_minutes"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="flex h-10 w-full rounded-md border border-input bg-slate-950/60 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value={10}>10 minutes (4 questions)</option>
                    <option value={20}>20 minutes (6 questions)</option>
                    <option value={30}>30 minutes (8 questions)</option>
                    <option value={45}>45 minutes (10 questions)</option>
                    <option value={60}>60 minutes (12 questions)</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="difficulty">Initial Difficulty</Label>
                  <select
                    id="difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                    className="flex h-10 w-full rounded-md border border-input bg-slate-950/60 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="focus_topics">
                  Focus Skills or Topics{" "}
                  <span className="text-xs font-normal text-slate-400">
                    (optional, comma-separated)
                  </span>
                </Label>
                <Input
                  id="focus_topics"
                  value={focusTopicsInput}
                  onChange={(e) => setFocusTopicsInput(e.target.value)}
                  placeholder="e.g. Django, PostgreSQL indexing, REST API security"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>3. Preparation Summary</CardTitle>
              <CardDescription>
                Review your interview configuration before entering the interview room.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <p className="text-xs text-slate-400">Role &amp; Type</p>
                  <p className="mt-0.5 font-medium text-slate-100">
                    {targetRole || "Unspecified"} &bull; {INTERVIEW_TYPE_LABELS[interviewType]}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <p className="text-xs text-slate-400">Persona &amp; Difficulty</p>
                  <p className="mt-0.5 font-medium text-slate-100">
                    {PERSONA_LABELS[persona]} &bull; {difficulty}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <p className="text-xs text-slate-400">Attached Resume</p>
                  <p className="mt-0.5 truncate font-medium text-slate-100">
                    {selectedResume ? selectedResume.original_filename : "None (Role-only)"}
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-400">
                Starting the interview activates fullscreen mode and automatic AI voice playback
                (use Save as Draft to test microphone and speaker devices first).
              </p>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => void handleCreate(false)}
                >
                  {isSubmitting && submitAction === "draft" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Saving draft...
                    </>
                  ) : (
                    "Save as Draft"
                  )}
                </Button>
                <Button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleCreate(true)}
                >
                  {isSubmitting && submitAction === "start" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Starting interview...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Start Interview
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
