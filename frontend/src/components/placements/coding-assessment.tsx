"use client";

import React, { useState } from "react";
import { AlertCircle, Code2, Loader2, Send } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AssessmentAnswerState, CodingSubmissionItem } from "@/types/placements";

interface CodingAssessmentProps {
  items: AssessmentAnswerState[];
  sandboxAvailable: boolean;
  sandboxReason: string;
  submissions: CodingSubmissionItem[];
  isSubmittingCode: boolean;
  isFinalizingRound: boolean;
  onSubmitCode: (questionId: string, language: string, sourceCode: string) => Promise<void>;
  onFinalizeRound: () => Promise<void>;
}

export function CodingAssessment({
  items,
  sandboxAvailable,
  sandboxReason,
  submissions,
  isSubmittingCode,
  isFinalizingRound,
  onSubmitCode,
  onFinalizeRound,
}: CodingAssessmentProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const current = items[selectedIdx]?.question;
  const spec = current?.coding_spec || {};
  const languages = spec.languages || ["python", "javascript", "java", "cpp"];

  const [language, setLanguage] = useState(languages[0] || "python");
  const [code, setCode] = useState(current?.code_snippet || "");

  if (!current) {
    return (
      <Card className="bg-slate-900/60">
        <CardContent className="p-6 text-sm text-slate-400">
          No coding problems assigned to this round.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4" data-testid="coding-assessment">
      {!sandboxAvailable ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <div>
            <p className="font-semibold">Automated Sandbox Execution Unavailable</p>
            <p className="mt-1 text-amber-100/90">{sandboxReason}</p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {items.map((item, idx) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={idx === selectedIdx ? "default" : "outline"}
            onClick={() => {
              setSelectedIdx(idx);
              setCode(item.question.code_snippet || "");
            }}
          >
            Problem {idx + 1}: {item.question.topic}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="bg-slate-900/60">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="capitalize">
                {current.difficulty}
              </Badge>
              <Badge variant="secondary">{current.topic}</Badge>
              {spec.time_limit_ms ? (
                <Badge variant="outline">{spec.time_limit_ms} ms</Badge>
              ) : null}
            </div>
            <CardTitle className="text-base">{current.prompt}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs text-slate-300">
            {spec.constraints && spec.constraints.length > 0 ? (
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wider text-slate-400">
                  Constraints
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  {spec.constraints.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {spec.examples && spec.examples.length > 0 ? (
              <div className="space-y-2">
                <p className="font-semibold uppercase tracking-wider text-slate-400">Examples</p>
                {spec.examples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 font-mono"
                  >
                    <p>Input: {ex.input}</p>
                    <p className="text-emerald-300">Output: {ex.output}</p>
                    {ex.explanation ? <p className="mt-1 font-sans text-slate-400">{ex.explanation}</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="bg-slate-900/60">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <CardTitle className="text-base">Solution Editor</CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="code-lang" className="text-xs text-slate-400">
                  Language
                </Label>
                <select
                  id="code-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                >
                  {languages.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <CardDescription className="text-xs">
              Hidden test cases remain server-side. Code submissions are persisted cleanly.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              aria-label="Source code editor"
              rows={12}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmittingCode || code.trim().length < 5}
                onClick={() => void onSubmitCode(current.id, language, code)}
              >
                {isSubmittingCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                Save Code Submission
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isFinalizingRound}
                onClick={() => void onFinalizeRound()}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Complete Coding Round
              </Button>
            </div>

            {submissions.length > 0 ? (
              <div className="space-y-1.5 pt-2 text-xs">
                <p className="font-semibold uppercase tracking-wider text-slate-400">
                  Recorded Submissions ({submissions.length})
                </p>
                {submissions.slice(0, 3).map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded border border-slate-800 bg-slate-950/60 p-2 text-slate-300"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {sub.language}
                      </Badge>
                      <Badge variant="warning" className="text-[10px]">
                        {sub.execution_status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{sub.execution_message}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
