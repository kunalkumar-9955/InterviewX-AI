"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Loader2,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  AssessmentQuestionPublic,
  AssessmentAnswerState,
  CodingSampleRunResult,
  CodingStaticReviewResult,
  CodingSubmissionItem,
} from "@/types/placements";

const LANGUAGE_LABELS: Record<string, string> = {
  c: "C (C11)",
  cpp: "C++ (C++17)",
  java: "Java (17)",
  python: "Python 3",
  javascript: "JavaScript (Node.js)",
  sql: "SQL",
};

interface CodingAssessmentProps {
  items: AssessmentAnswerState[];
  sandboxAvailable: boolean;
  sandboxReason: string;
  submissions: CodingSubmissionItem[];
  isSubmittingCode: boolean;
  isFinalizingRound: boolean;
  onRunSampleTests?: (
    questionId: string,
    language: string,
    sourceCode: string,
    customInput?: string | null
  ) => Promise<CodingSampleRunResult | null>;
  onReviewStatic?: (
    questionId: string,
    language: string,
    sourceCode: string
  ) => Promise<CodingStaticReviewResult | null>;
  onSubmitCode: (questionId: string, language: string, sourceCode: string) => Promise<void>;
  onFinalizeRound: () => Promise<void>;
}

function getStarterCode(question: AssessmentQuestionPublic | undefined, lang: string): string {
  if (!question) return "";
  const starterMap = question.coding_spec?.starter_code;
  if (starterMap && typeof starterMap[lang] === "string") {
    return starterMap[lang];
  }
  return question.code_snippet || "";
}

export function CodingAssessment({
  items,
  sandboxAvailable,
  sandboxReason,
  submissions,
  isSubmittingCode,
  isFinalizingRound,
  onRunSampleTests,
  onReviewStatic,
  onSubmitCode,
  onFinalizeRound,
}: CodingAssessmentProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const current = items[selectedIdx]?.question;
  const spec = current?.coding_spec || {};
  const languages = useMemo(
    () => spec.languages || ["c", "cpp", "java", "python", "javascript"],
    [spec.languages]
  );

  const [language, setLanguage] = useState(
    languages.includes("python") ? "python" : languages[0] || "python"
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [isRunningSample, setIsRunningSample] = useState(false);
  const [sampleResult, setSampleResult] = useState<CodingSampleRunResult | null>(null);
  const [isReviewingStatic, setIsReviewingStatic] = useState(false);
  const [staticReview, setStaticReview] = useState<CodingStaticReviewResult | null>(null);

  if (!current) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          No coding problems assigned to this round.
        </CardContent>
      </Card>
    );
  }

  const draftKey = `${current.id}:${language}`;
  const code = drafts[draftKey] ?? getStarterCode(current, language);

  function updateCode(nextCode: string) {
    setDrafts((prev) => ({ ...prev, [draftKey]: nextCode }));
  }

  function handleSelectProblem(idx: number) {
    setSelectedIdx(idx);
    setSampleResult(null);
    setStaticReview(null);
    const nextQ = items[idx]?.question;
    const nextLangs = nextQ?.coding_spec?.languages || languages;
    if (!nextLangs.includes(language)) {
      setLanguage(nextLangs[0] || "python");
    }
  }

  function handleLanguageChange(nextLang: string) {
    setLanguage(nextLang);
    setSampleResult(null);
  }

  function handleResetStarter() {
    updateCode(getStarterCode(current, language));
  }

  async function handleRunSamples() {
    if (!onRunSampleTests || !current) return;
    setIsRunningSample(true);
    try {
      const res = await onRunSampleTests(
        current.id,
        language,
        code,
        useCustomInput ? customInput : null
      );
      setSampleResult(res);
    } finally {
      setIsRunningSample(false);
    }
  }

  function statusBadgeVariant(status: string): "success" | "destructive" | "warning" {
    if (status === "accepted" || status === "passed") return "success";
    if (
      status === "wrong_answer" ||
      status === "compilation_error" ||
      status === "compile_error" ||
      status === "runtime_error" ||
      status === "time_limit_exceeded" ||
      status === "memory_limit_exceeded" ||
      status === "failed"
    ) {
      return "destructive";
    }
    return "warning";
  }

  function statusLabel(status: string): string {
    const map: Record<string, string> = {
      accepted: "Accepted",
      wrong_answer: "Wrong Answer",
      compilation_error: "Compilation Error",
      compile_error: "Compilation Error",
      runtime_error: "Runtime Error",
      time_limit_exceeded: "Time Limit Exceeded",
      memory_limit_exceeded: "Memory Limit Exceeded",
      execution_unavailable: "Execution Unavailable",
      sandbox_error: "Sandbox Error",
      passed: "Passed",
      failed: "Failed",
    };
    return map[status] || status.replace(/_/g, " ");
  }

  async function handleStaticReview() {
    if (!onReviewStatic || !current) return;
    setIsReviewingStatic(true);
    try {
      const res = await onReviewStatic(current.id, language, code);
      setStaticReview(res);
    } finally {
      setIsReviewingStatic(false);
    }
  }

  const questionSubmissions = submissions.filter((s) => s.question === current.id);

  return (
    <div className="space-y-4" data-testid="coding-assessment">
      {!sandboxAvailable ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div>
            <p className="font-semibold">Isolated Code Execution Runner Unavailable</p>
            <p className="mt-1 opacity-90">{sandboxReason}</p>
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
            onClick={() => handleSelectProblem(idx)}
          >
            Problem {idx + 1}: {item.question.topic}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Left Pane: Problem Statement, I/O Format, Constraints, Examples */}
        <Card>
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="capitalize">
                {current.difficulty}
              </Badge>
              <Badge variant="secondary">{current.topic}</Badge>
              {spec.time_limit_ms ? (
                <Badge variant="outline">{spec.time_limit_ms} ms</Badge>
              ) : null}
              {spec.memory_limit_mb ? (
                <Badge variant="outline">{spec.memory_limit_mb} MB</Badge>
              ) : null}
            </div>
            <CardTitle className="text-base leading-relaxed">{current.prompt}</CardTitle>
          </CardHeader>

          <CardContent className="space-y-4 text-xs text-muted-foreground">
            {spec.input_format || spec.output_format ? (
              <div className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-2">
                {spec.input_format ? (
                  <div>
                    <p className="font-semibold uppercase tracking-wider text-foreground">
                      Input Format
                    </p>
                    <p className="mt-1 leading-relaxed">{spec.input_format}</p>
                  </div>
                ) : null}
                {spec.output_format ? (
                  <div>
                    <p className="font-semibold uppercase tracking-wider text-foreground">
                      Output Format
                    </p>
                    <p className="mt-1 leading-relaxed">{spec.output_format}</p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {spec.constraints && spec.constraints.length > 0 ? (
              <div>
                <p className="mb-1.5 font-semibold uppercase tracking-wider text-foreground">
                  Constraints
                </p>
                <ul className="list-disc space-y-1 pl-4 font-mono text-[11px]">
                  {spec.constraints.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {spec.examples && spec.examples.length > 0 ? (
              <div className="space-y-2.5">
                <p className="font-semibold uppercase tracking-wider text-foreground">Examples</p>
                {spec.examples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="space-y-1 rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px]"
                  >
                    <p className="text-foreground">
                      <span className="font-semibold">Input:</span>{" "}
                      <span className="whitespace-pre-wrap">{ex.input}</span>
                    </p>
                    <p className="text-emerald-700 dark:text-emerald-300">
                      <span className="font-semibold">Output:</span>{" "}
                      <span className="whitespace-pre-wrap">{ex.output}</span>
                    </p>
                    {ex.explanation ? (
                      <p className="pt-0.5 font-sans text-muted-foreground">{ex.explanation}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Right Pane: Code Editor, Language Selector, Run / Submit / Review */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <CardTitle className="text-base">Solution Editor</CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Label htmlFor="code-lang" className="text-xs text-muted-foreground">
                  Language
                </Label>
                <select
                  id="code-lang"
                  aria-label="Programming language"
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                >
                  {languages.map((lang) => (
                    <option key={lang} value={lang}>
                      {LANGUAGE_LABELS[lang] || lang}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetStarter}
                  className="h-8 px-2 text-xs"
                  title="Reset editor to starter template"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </Button>
              </div>
            </div>
            <CardDescription className="text-xs">
              Select C, C++, Java, Python, or JavaScript. Hidden test cases remain protected server-side.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            <Textarea
              aria-label="Source code editor"
              rows={14}
              value={code}
              onChange={(e) => updateCode(e.target.value)}
              spellCheck={false}
              className="min-h-[260px] font-mono text-xs leading-relaxed"
            />

            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={useCustomInput}
                    onChange={(e) => setUseCustomInput(e.target.checked)}
                    className="rounded border-input"
                  />
                  Use custom stdin input
                </label>
                <span className="text-[11px] text-muted-foreground">
                  {useCustomInput
                    ? "Run Code executes against custom stdin"
                    : "Run Code executes visible sample test cases"}
                </span>
              </div>
              {useCustomInput ? (
                <Textarea
                  aria-label="Custom stdin input"
                  rows={3}
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder="Enter stdin for custom test execution..."
                  spellCheck={false}
                  className="font-mono text-xs"
                />
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {onRunSampleTests ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isRunningSample || code.trim().length < 5}
                    onClick={() => void handleRunSamples()}
                  >
                    {isRunningSample ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {useCustomInput ? "Run Code" : "Run Sample Tests"}
                  </Button>
                ) : null}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmittingCode || code.trim().length < 5}
                  onClick={() => void onSubmitCode(current.id, language, code)}
                >
                  {isSubmittingCode ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : null}
                  Submit Solution
                </Button>

                {onReviewStatic ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isReviewingStatic || code.trim().length < 10}
                    onClick={() => void handleStaticReview()}
                  >
                    {isReviewingStatic ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    AI Complexity Review
                  </Button>
                ) : null}
              </div>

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

            {sampleResult ? (
              <div
                data-testid="coding-sample-run-output"
                className="space-y-2 rounded-lg border border-border bg-muted/40 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {useCustomInput ? "Custom Input Result" : "Sample Test Result"}
                  </span>
                  <Badge variant={statusBadgeVariant(sampleResult.status)}>
                    {statusLabel(sampleResult.status)}
                    {sampleResult.time_ms !== undefined && sampleResult.time_ms !== null
                      ? ` • ${sampleResult.time_ms} ms`
                      : ""}
                  </Badge>
                </div>
                <p className="text-muted-foreground">{sampleResult.message}</p>
                {sampleResult.compile_error ? (
                  <pre className="overflow-x-auto rounded border border-red-500/40 bg-red-500/10 p-2 font-mono text-[11px] text-red-700 dark:text-red-300">
                    {sampleResult.compile_error}
                  </pre>
                ) : null}
                {sampleResult.test_results.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    {sampleResult.test_results.map((tr, idx) => (
                      <div
                        key={idx}
                        className="space-y-1.5 rounded border border-border bg-card p-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                            {tr.passed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
                            )}
                            {tr.is_custom ? "Custom Execution" : `Sample Case #${String(tr.test_case ?? idx + 1)}`}
                            {tr.timed_out ? (
                              <Badge variant="destructive" className="text-[10px]">
                                Timeout
                              </Badge>
                            ) : null}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {tr.time_ms ? `${String(tr.time_ms)} ms` : ""}
                          </span>
                        </div>
                        {tr.is_custom ? (
                          <div className="grid gap-1.5 rounded bg-muted/50 p-2 font-mono text-[11px] sm:grid-cols-2">
                            <p className="whitespace-pre-wrap text-foreground/85">
                              <span className="font-semibold">Stdin:</span>{" "}
                              {String(tr.input ?? "") || "(empty)"}
                            </p>
                            <p className="whitespace-pre-wrap text-foreground">
                              <span className="font-semibold">Stdout:</span>{" "}
                              {String(tr.actual_output ?? "") || "(empty)"}
                            </p>
                          </div>
                        ) : !tr.passed && (tr.expected_output !== undefined || tr.actual_output !== undefined) ? (
                          <div className="grid gap-1.5 rounded bg-muted/50 p-2 font-mono text-[11px] sm:grid-cols-2">
                            <p className="whitespace-pre-wrap text-foreground/85">
                              <span className="font-semibold">Expected:</span>{" "}
                              {String(tr.expected_output ?? "")}
                            </p>
                            <p className="whitespace-pre-wrap text-red-700 dark:text-red-300">
                              <span className="font-semibold">Actual:</span>{" "}
                              {String(tr.actual_output ?? "")}
                            </p>
                          </div>
                        ) : null}
                        {tr.error ? (
                          <pre className="overflow-x-auto rounded border border-red-500/30 bg-red-500/10 p-2 font-mono text-[11px] text-red-700 dark:text-red-300">
                            {String(tr.error)}
                          </pre>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {staticReview ? (
              <div
                data-testid="coding-static-review"
                className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    AI Complexity &amp; Code Quality Review
                  </span>
                  <Badge variant="outline">Static Only &bull; No Runtime Execution</Badge>
                </div>
                <p className="text-[11px] text-muted-foreground">{staticReview.notice}</p>
                {staticReview.available ? (
                  <div className="space-y-1.5 text-foreground">
                    <p>
                      <span className="font-medium">Estimated Time / Space:</span>{" "}
                      {staticReview.time_complexity} &bull; {staticReview.space_complexity}
                    </p>
                    {staticReview.summary ? (
                      <p className="text-muted-foreground">{staticReview.summary}</p>
                    ) : null}
                    {staticReview.improvements.length > 0 ? (
                      <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                        {staticReview.improvements.map((imp, idx) => (
                          <li key={idx}>{imp}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {questionSubmissions.length > 0 ? (
              <div className="space-y-1.5 pt-2 text-xs">
                <p className="font-semibold uppercase tracking-wider text-muted-foreground">
                  Recorded Submissions ({questionSubmissions.length})
                </p>
                {questionSubmissions.slice(0, 3).map((sub) => {
                  const maxTime = sub.test_results.reduce<number>(
                    (acc, r) => Math.max(acc, Number(r.time_ms || 0)),
                    0
                  );
                  const passedCount = sub.test_results.filter((r) => Boolean(r.passed)).length;
                  const firstCompileErr = sub.test_results.find((r) => Boolean(r.compile_error))?.compile_error;
                  return (
                    <div
                      key={sub.id}
                      className="space-y-1 rounded-lg border border-border bg-muted/40 p-2.5 text-foreground"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {LANGUAGE_LABELS[sub.language] || sub.language}
                        </Badge>
                        <div className="flex items-center gap-2">
                          {sub.test_results.length > 0 && !firstCompileErr ? (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {passedCount}/{sub.test_results.length} passed
                              {maxTime > 0 ? ` • ${maxTime} ms` : ""}
                            </span>
                          ) : null}
                          <Badge
                            variant={statusBadgeVariant(sub.execution_status)}
                            className="text-[10px]"
                          >
                            {statusLabel(sub.execution_status)}
                          </Badge>
                        </div>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{sub.execution_message}</p>
                      {firstCompileErr ? (
                        <pre className="overflow-x-auto rounded border border-red-500/30 bg-red-500/10 p-2 font-mono text-[11px] text-red-700 dark:text-red-300">
                          {String(firstCompileErr)}
                        </pre>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
