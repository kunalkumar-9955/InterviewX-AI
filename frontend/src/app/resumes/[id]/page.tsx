"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { ExtractedProfileEditor } from "@/components/resumes/extracted-profile-editor";
import { ResumeAnalysisPanel } from "@/components/resumes/resume-analysis-panel";
import {
  AnalysisStatusBadge,
  formatFileSize,
  ProcessingStatusBadge,
} from "@/components/resumes/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { resumeService } from "@/services/resume.service";
import type { ResumeDetail, UpdateExtractedProfilePayload } from "@/types/resume";

type DetailTab = "profile" | "analysis" | "source";

export default function ResumeDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const resumeId = params?.id;

  const [resume, setResume] = useState<ResumeDetail | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>("profile");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadResume = useCallback(async () => {
    if (!resumeId) return;
    setErrorMessage(null);
    try {
      const detail = await resumeService.getResume(resumeId);
      setResume(detail);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to load resume details.");
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  }, [resumeId]);

  useEffect(() => {
    if (isAuthLoading || !isAuthenticated) return;
    void loadResume();
  }, [isAuthLoading, isAuthenticated, loadResume]);

  async function handleSaveProfile(payload: UpdateExtractedProfilePayload) {
    if (!resumeId) {
      throw new Error("Missing resume id.");
    }
    const updatedProfile = await resumeService.updateExtractedProfile(resumeId, payload);
    setResume((prev) => (prev ? { ...prev, extracted_profile: updatedProfile } : prev));
    toast.success("Extracted profile updated.");
    return updatedProfile;
  }

  async function handleRetry() {
    if (!resumeId) return;
    setIsRetrying(true);
    try {
      const updated = await resumeService.retryProcessing(resumeId, false);
      setResume(updated);
      toast.success("Resume processing retried.");
    } catch (err) {
      const { message } = extractApiError(err, "Failed to retry resume processing.");
      toast.error(message);
    } finally {
      setIsRetrying(false);
    }
  }

  async function handleDelete() {
    if (!resumeId) return;
    setIsDeleting(true);
    try {
      await resumeService.deleteResume(resumeId);
      toast.success("Resume deleted.");
      router.replace("/resumes");
    } catch (err) {
      const { message } = extractApiError(err, "Failed to delete resume.");
      toast.error(message);
      setIsDeleting(false);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <Button asChild variant="ghost" size="sm">
              <Link href="/resumes">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Resumes
              </Link>
            </Button>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
              Loading resume intelligence details...
            </div>
          ) : errorMessage || !resume ? (
            <Card>
              <CardContent className="p-6">
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                  <span>{errorMessage || "Resume not found."}</span>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <ProcessingStatusBadge status={resume.processing_status} />
                    <AnalysisStatusBadge status={resume.analysis_status} />
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <ShieldCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                      Private Storage
                    </span>
                  </div>
                  <h1 className="truncate text-2xl font-semibold tracking-tight text-foreground">
                    {resume.original_filename}
                  </h1>
                  <p className="text-xs text-muted-foreground">
                    {resume.file_type.toUpperCase()} &bull; {formatFileSize(resume.file_size)}
                    {resume.page_count ? ` • ${resume.page_count} page(s)` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isRetrying}
                    onClick={() => void handleRetry()}
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${isRetrying ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    {isRetrying ? "Retrying..." : "Retry Processing"}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete
                  </Button>
                </div>
              </section>

              {confirmDelete ? (
                <div
                  role="alertdialog"
                  aria-label="Confirm resume deletion"
                  className="flex flex-col gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-sm text-red-700 dark:text-red-200">
                    Are you sure you want to delete <strong>{resume.original_filename}</strong>?
                    This removes the stored file and all extracted data permanently.
                  </p>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isDeleting}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isDeleting}
                      onClick={() => void handleDelete()}
                    >
                      {isDeleting ? "Deleting..." : "Confirm Delete"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {resume.extraction_error ? (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200"
                >
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium">
                      {resume.requires_ocr ? "OCR Required" : "Extraction Error"}
                    </p>
                    <p className="mt-0.5 text-xs opacity-90">{resume.extraction_error}</p>
                  </div>
                </div>
              ) : null}

              <div role="tablist" aria-label="Resume intelligence sections" className="flex gap-2 border-b border-border pb-2">
                {(
                  [
                    ["profile", "Extracted Profile"],
                    ["analysis", "AI Analysis"],
                    ["source", "Extracted Source Text"],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    role="tab"
                    type="button"
                    aria-selected={activeTab === tabId}
                    onClick={() => setActiveTab(tabId)}
                    className={cn(
                      "rounded-md px-3.5 py-2 text-sm font-medium transition-colors",
                      activeTab === tabId
                        ? "bg-secondary text-foreground"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {activeTab === "profile" ? (
                resume.extracted_profile ? (
                  <ExtractedProfileEditor
                    profile={resume.extracted_profile}
                    onSave={handleSaveProfile}
                  />
                ) : (
                  <Card>
                    <CardContent className="p-6 text-sm text-muted-foreground">
                      No extracted profile is available because text extraction did not complete.
                    </CardContent>
                  </Card>
                )
              ) : null}

              {activeTab === "analysis" ? (
                <ResumeAnalysisPanel
                  analysis={resume.analysis}
                  isRetrying={isRetrying}
                  onRetry={handleRetry}
                />
              ) : null}

              {activeTab === "source" ? (
                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                      <CardTitle>Extracted Source Text</CardTitle>
                    </div>
                    <CardDescription>
                      Raw normalized text extracted from your document. Private file paths are never
                      exposed.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {resume.raw_extracted_text ? (
                      <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-4 text-xs leading-relaxed text-foreground">
                        {resume.raw_extracted_text}
                      </pre>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No extracted text available for this document.
                      </p>
                    )}
                  </CardContent>
                </Card>
              ) : null}
            </>
          )}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
