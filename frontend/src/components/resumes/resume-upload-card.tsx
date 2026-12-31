"use client";

import React, { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FileText, Loader2, UploadCloud, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { formatFileSize } from "@/components/resumes/status-badges";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx"];

interface ResumeUploadCardProps {
  onUpload: (file: File, onProgress: (pct: number) => void) => Promise<void>;
}

export function validateClientResumeFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasAllowedExt) {
    return "Unsupported file format. Please select a PDF (.pdf) or DOCX (.docx) file.";
  }
  if (file.size <= 0) {
    return "The selected file is empty.";
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return "File exceeds the 5 MB maximum upload limit.";
  }
  return null;
}

export function ResumeUploadCard({ onUpload }: ResumeUploadCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function selectCandidateFile(file: File | undefined | null) {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!file) return;
    const validationError = validateClientResumeFile(file);
    if (validationError) {
      setSelectedFile(null);
      setErrorMessage(validationError);
      return;
    }
    setSelectedFile(file);
  }

  function handleDragOver(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    selectCandidateFile(file);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedFile) {
      setErrorMessage("Please choose a PDF or DOCX resume file first.");
      return;
    }

    const uploadedName = selectedFile.name;
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsUploading(true);
    setUploadProgress(0);

    try {
      await onUpload(selectedFile, (pct) => setUploadProgress(pct));
      setSelectedFile(null);
      setUploadProgress(0);
      setSuccessMessage(`${uploadedName} uploaded and processed.`);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    } catch (err) {
      const { message } = extractApiError(err, "Upload failed. Please try again.");
      setErrorMessage(message);
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload Resume</CardTitle>
        <CardDescription>
          Upload a PDF or DOCX resume (up to 5 MB). Files are stored privately on the server and
          parsed automatically.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {successMessage ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>{successMessage}</span>
            </div>
          ) : null}

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              "flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
              isDragging
                ? "border-sky-600 bg-sky-100/80 dark:border-sky-400 dark:bg-sky-500/15"
                : "border-sky-300/90 bg-sky-50/70 hover:border-sky-500 hover:bg-sky-50 dark:border-sky-500/35 dark:bg-sky-950/25 dark:hover:border-sky-400/60 dark:hover:bg-sky-950/40"
            )}
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-sky-200 bg-white text-sky-600 shadow-sm dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-400">
              <UploadCloud className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-foreground">
              Drag and drop your resume here, or browse from your device
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Supported formats: PDF (.pdf), Word (.docx) &bull; Max size: 5 MB
            </p>
            <input
              ref={inputRef}
              id="resume-file-input"
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => selectCandidateFile(e.target.files?.[0])}
              className="sr-only"
              aria-label="Select resume file"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 bg-background hover:bg-accent"
              disabled={isUploading}
              onClick={() => inputRef.current?.click()}
            >
              Choose file
            </Button>
          </div>

          {selectedFile ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/60 px-4 py-3 dark:border-sky-500/30 dark:bg-sky-950/30">
              <div className="flex min-w-0 items-center gap-3">
                <FileText
                  className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatFileSize(selectedFile.size)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Clear selected file"
                disabled={isUploading}
                onClick={() => {
                  setSelectedFile(null);
                  setErrorMessage(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
                className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {isUploading ? (
            <div className="space-y-1.5" aria-live="polite">
              <div className="flex items-center justify-between text-xs text-foreground/85">
                <span>
                  {uploadProgress < 100
                    ? "Uploading resume..."
                    : "Extracting text and structuring resume..."}
                </span>
                <span className="font-mono font-medium">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-sky-100 dark:bg-slate-800">
                <div
                  className="h-full bg-sky-600 transition-all dark:bg-sky-500"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={!selectedFile || isUploading}>
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Processing resume...
                </>
              ) : (
                "Upload & Extract Resume"
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
