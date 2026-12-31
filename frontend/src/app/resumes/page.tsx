"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Cpu,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { ResumeUploadCard } from "@/components/resumes/resume-upload-card";
import {
  AnalysisStatusBadge,
  formatFileSize,
  ProcessingStatusBadge,
} from "@/components/resumes/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { resumeService } from "@/services/resume.service";
import type { AIProviderStatus, ResumeSummary } from "@/types/resume";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ResumesPage() {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [aiStatus, setAiStatus] = useState<AIProviderStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const fetchResumes = useCallback(async () => {
    setLoadError(null);
    try {
      const [list, ai] = await Promise.all([
        resumeService.listResumes(),
        resumeService.getAIStatus().catch(() => null),
      ]);
      setResumes(list);
      setAiStatus(ai);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load resumes.");
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    void fetchResumes();
  }, [fetchResumes, isAuthLoading, isAuthenticated]);

  async function handleUpload(file: File, onProgress: (pct: number) => void) {
    const created = await resumeService.uploadResume(file, onProgress);
    const list = await resumeService.listResumes();
    setResumes(list);
    if (created.requires_ocr) {
      toast.warning("Resume uploaded, but PDF requires OCR for text extraction.");
    } else if (created.processing_status === "failed") {
      toast.error(created.extraction_error || "Resume extraction failed.");
    } else {
      toast.success("Resume uploaded and extracted successfully.");
    }
  }

  async function handleRetry(resumeId: string) {
    setRetryingId(resumeId);
    try {
      await resumeService.retryProcessing(resumeId, false);
      await fetchResumes();
      toast.success("Resume processing retried.");
    } catch (err) {
      const { message } = extractApiError(err, "Failed to retry resume processing.");
      toast.error(message);
    } finally {
      setRetryingId(null);
    }
  }

  async function handleDelete(resumeId: string) {
    setDeletingId(resumeId);
    try {
      await resumeService.deleteResume(resumeId);
      setResumes((prev) => prev.filter((item) => item.id !== resumeId));
      setConfirmDeleteId(null);
      toast.success("Resume deleted.");
    } catch (err) {
      const { message } = extractApiError(err, "Unable to delete resume.");
      toast.error(message);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="success">Available Now</Badge>
                <Badge variant="secondary">Resume Intelligence</Badge>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Resume Management
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Upload PDF or DOCX resumes, review extracted candidate facts, and view AI analysis
                when a provider is active.
              </p>
            </div>
          </div>

          {aiStatus && !aiStatus.available ? (
            <div
              role="status"
              className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200"
            >
              <Cpu className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <div>
                <p className="font-medium">
                  AI Provider Status: {aiStatus.provider_name || "none"} unavailable
                </p>
                <p className="mt-0.5 text-xs opacity-90">{aiStatus.message}</p>
              </div>
            </div>
          ) : null}

          <ResumeUploadCard onUpload={handleUpload} />

          <Card>
            <CardHeader>
              <CardTitle>Your Resumes ({resumes.length})</CardTitle>
              <CardDescription>
                All uploaded documents are stored privately and accessible only to your account.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {isLoading ? (
                <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  Loading your resumes...
                </div>
              ) : loadError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                  <span>{loadError}</span>
                </div>
              ) : resumes.length === 0 ? (
                <div className="rounded-xl border-2 border-dashed border-border bg-muted/35 p-10 text-center">
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <FileText className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-foreground">No resumes uploaded yet</p>
                  <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                    Upload a PDF or DOCX resume above to extract structured skills, education, and
                    projects for personalized mock interviews.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {resumes.map((resume) => {
                    const isConfirming = confirmDeleteId === resume.id;
                    const isDeleting = deletingId === resume.id;
                    const isRetrying = retryingId === resume.id;

                    return (
                      <div
                        key={resume.id}
                        className="rounded-xl border border-border bg-muted/35 p-4 transition-colors hover:border-sky-500/40"
                      >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <FileText
                                className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
                                aria-hidden="true"
                              />
                              <Link
                                href={`/resumes/${resume.id}`}
                                className="truncate text-base font-medium text-foreground hover:text-sky-600 dark:hover:text-sky-400"
                              >
                                {resume.original_filename}
                              </Link>
                              <ProcessingStatusBadge status={resume.processing_status} />
                              <AnalysisStatusBadge status={resume.analysis_status} />
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {resume.file_type.toUpperCase()} &bull;{" "}
                              {formatFileSize(resume.file_size)} &bull; Uploaded{" "}
                              {formatTimestamp(resume.created_at)}
                            </p>
                            {resume.extraction_error ? (
                              <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                {resume.extraction_error}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {resume.processing_status === "failed" ||
                            resume.analysis_status === "unavailable" ||
                            resume.analysis_status === "failed" ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isRetrying}
                                onClick={() => void handleRetry(resume.id)}
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`}
                                  aria-hidden="true"
                                />
                                Retry
                              </Button>
                            ) : null}

                            <Button asChild size="sm" variant="secondary">
                              <Link href={`/resumes/${resume.id}`}>
                                View Details
                                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </Link>
                            </Button>

                            {!isConfirming ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Delete ${resume.original_filename}`}
                                onClick={() => setConfirmDeleteId(resume.id)}
                                className="text-muted-foreground hover:text-red-600 dark:hover:text-red-300"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                Delete
                              </Button>
                            ) : null}
                          </div>
                        </div>

                        {isConfirming ? (
                          <div
                            role="alertdialog"
                            aria-label={`Confirm deletion of ${resume.original_filename}`}
                            className="mt-4 flex flex-col gap-3 rounded-lg border border-red-500/40 bg-red-500/10 p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <p className="text-xs text-red-700 dark:text-red-200">
                              Delete <strong>{resume.original_filename}</strong>? This permanently
                              removes the stored file, extracted profile, and analysis.
                            </p>
                            <div className="flex items-center gap-2 shrink-0">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Cancel
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                disabled={isDeleting}
                                onClick={() => void handleDelete(resume.id)}
                              >
                                {isDeleting ? "Deleting..." : "Confirm Delete"}
                              </Button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
