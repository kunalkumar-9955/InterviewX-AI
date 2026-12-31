"use client";

import React from "react";
import { AlertTriangle, RefreshCw, Sparkles } from "lucide-react";

import { AnalysisStatusBadge } from "@/components/resumes/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ResumeAnalysis } from "@/types/resume";

interface ResumeAnalysisPanelProps {
  analysis: ResumeAnalysis | null;
  isRetrying: boolean;
  onRetry: () => Promise<void>;
}

export function ResumeAnalysisPanel({
  analysis,
  isRetrying,
  onRetry,
}: ResumeAnalysisPanelProps) {
  const status = analysis?.status ?? "pending";

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <CardTitle>AI Resume Analysis</CardTitle>
            <Badge variant="outline">AI-Generated Recommendations</Badge>
            <AnalysisStatusBadge status={status} />
          </div>
          <CardDescription className="mt-1">
            Generated insights grounded strictly in your extracted resume content, kept separate
            from factual extracted fields.
          </CardDescription>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isRetrying}
          onClick={() => void onRetry()}
        >
          <RefreshCw
            className={`h-4 w-4 ${isRetrying ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          {isRetrying ? "Retrying..." : "Retry Analysis"}
        </Button>
      </CardHeader>

      <CardContent>
        {status !== "completed" || !analysis ? (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">
                {status === "unavailable"
                  ? "AI provider is currently unavailable"
                  : status === "failed"
                    ? "AI analysis could not be validated"
                    : "AI analysis is pending"}
              </p>
              <p className="text-xs opacity-90">
                {analysis?.error_message ||
                  "Deterministic resume extraction completed. Start a local Ollama model or retry when an AI provider is available."}
              </p>
              {analysis?.provider_name ? (
                <p className="text-xs opacity-80">
                  Configured provider: {analysis.provider_name}
                  {analysis.model_name ? ` (${analysis.model_name})` : ""}
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                Provider: <strong className="text-foreground">{analysis.provider_name}</strong>
              </span>
              {analysis.model_name ? (
                <span>
                  &bull; Model: <strong className="text-foreground">{analysis.model_name}</strong>
                </span>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-muted/35 p-4 sm:col-span-2">
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Resume Summary
                </h4>
                <p className="text-sm leading-relaxed text-foreground">{analysis.summary}</p>
              </div>

              <div className="rounded-lg border border-border bg-muted/35 p-4">
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Technical Skill Analysis
                </h4>
                <p className="text-sm text-foreground/85">{analysis.technical_skill_analysis}</p>
              </div>

              <div className="rounded-lg border border-border bg-muted/35 p-4">
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Experience Relevance
                </h4>
                <p className="text-sm text-foreground/85">{analysis.experience_relevance}</p>
              </div>

              <div className="rounded-lg border border-border bg-muted/35 p-4">
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Project Presentation Quality
                </h4>
                <p className="text-sm text-foreground/85">{analysis.project_presentation_quality}</p>
              </div>

              <div className="rounded-lg border border-border bg-muted/35 p-4">
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Education Summary
                </h4>
                <p className="text-sm text-foreground/85">{analysis.education_summary}</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["Strengths", analysis.strengths],
                  ["Missing or Unclear Information", analysis.missing_or_unclear_info],
                  ["Suggestions for Improvement", analysis.improvement_suggestions],
                  ["Recommended Technical Topics to Prepare", analysis.recommended_technical_topics],
                  ["Potential Interview Discussion Areas", analysis.potential_interview_areas],
                ] as const
              ).map(([title, items]) => (
                <div
                  key={title}
                  className="rounded-lg border border-border bg-muted/35 p-4"
                >
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {title}
                  </h4>
                  {items && items.length > 0 ? (
                    <ul className="list-disc space-y-1.5 pl-4 text-sm text-foreground/85">
                      {items.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">None noted.</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
