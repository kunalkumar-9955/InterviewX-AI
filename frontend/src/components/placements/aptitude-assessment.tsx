"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Flag,
  Loader2,
  Send,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AssessmentAnswerState } from "@/types/placements";

interface AssessmentRunnerProps {
  title: string;
  items: AssessmentAnswerState[];
  initialRemainingSeconds: number;
  isSubmitting: boolean;
  onSaveAnswer: (
    questionId: string,
    selectedAnswer: Record<string, unknown>,
    isMarkedForReview: boolean
  ) => Promise<void>;
  onSubmitRound: (submissionId: string) => Promise<void>;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function hasSelectedAnswer(ans: Record<string, unknown> | undefined): boolean {
  if (!ans) return false;
  if (typeof ans.key === "string" && ans.key.trim()) return true;
  if (Array.isArray(ans.keys) && ans.keys.length > 0) return true;
  if (ans.value !== undefined && ans.value !== null && String(ans.value).trim() !== "") return true;
  if (typeof ans.text === "string" && ans.text.trim()) return true;
  return false;
}

export function AssessmentRunner({
  title,
  items,
  initialRemainingSeconds,
  isSubmitting,
  onSaveAnswer,
  onSubmitRound,
}: AssessmentRunnerProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(initialRemainingSeconds);
  const [answersMap, setAnswersMap] = useState<Record<string, Record<string, unknown>>>(() => {
    const map: Record<string, Record<string, unknown>> = {};
    for (const item of items) {
      map[item.question.id] = item.selected_answer || {};
    }
    return map;
  });
  const [reviewMap, setReviewMap] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const item of items) {
      map[item.question.id] = Boolean(item.is_marked_for_review);
    }
    return map;
  });
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const autoSubmittedRef = useRef(false);
  const submissionIdRef = useRef(`sub-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const pendingSavePromisesRef = useRef<Set<Promise<void>>>(new Set());

  const handleConfirmSubmit = useCallback(async () => {
    if (pendingSavePromisesRef.current.size > 0) {
      await Promise.allSettled(Array.from(pendingSavePromisesRef.current));
    }
    await onSubmitRound(submissionIdRef.current);
  }, [onSubmitRound]);

  useEffect(() => {
    setRemainingSeconds(initialRemainingSeconds);
  }, [initialRemainingSeconds]);

  // Countdown timer + automatic submission on expiry
  useEffect(() => {
    if (remainingSeconds <= 0) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            void handleConfirmSubmit();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [handleConfirmSubmit, remainingSeconds]);

  const currentItem = items[currentIdx];

  const handleAnswerChange = useCallback(
    async (questionId: string, nextVal: Record<string, unknown>, markOverride?: boolean) => {
      const nextMark = markOverride !== undefined ? markOverride : Boolean(reviewMap[questionId]);
      setAnswersMap((prev) => ({ ...prev, [questionId]: nextVal }));
      if (markOverride !== undefined) {
        setReviewMap((prev) => ({ ...prev, [questionId]: nextMark }));
      }
      setIsSaving(true);
      const savePromise = Promise.resolve(onSaveAnswer(questionId, nextVal, nextMark));
      pendingSavePromisesRef.current.add(savePromise);
      try {
        await savePromise;
      } finally {
        pendingSavePromisesRef.current.delete(savePromise);
        if (pendingSavePromisesRef.current.size === 0) {
          setIsSaving(false);
        }
      }
    },
    [onSaveAnswer, reviewMap]
  );

  if (!currentItem) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          No assessment questions loaded for this round.
        </CardContent>
      </Card>
    );
  }

  const q = currentItem.question;
  const currentAnswer = answersMap[q.id] || {};
  const isMarked = Boolean(reviewMap[q.id]);
  const answeredCount = items.filter((item) => hasSelectedAnswer(answersMap[item.question.id])).length;

  return (
    <div className="space-y-4" data-testid="assessment-runner">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
        <div>
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <p className="text-xs text-muted-foreground">
            Answered {answeredCount} of {items.length} &bull;{" "}
            {isSaving ? "Saving answer..." : "All edits synced"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Badge
            variant={remainingSeconds < 120 ? "destructive" : "outline"}
            className="inline-flex items-center gap-1.5 font-mono text-xs"
            data-testid="assessment-timer"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {formatTimer(remainingSeconds)}
          </Badge>
          {!confirmSubmit ? (
            <Button
              type="button"
              size="sm"
              disabled={isSubmitting}
              onClick={() => setConfirmSubmit(true)}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Finish &amp; Submit
            </Button>
          ) : null}
        </div>
      </div>

      {confirmSubmit ? (
        <div
          role="alertdialog"
          aria-label="Confirm round submission"
          className="flex flex-col gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-xs text-foreground">
            Submit {answeredCount} answered out of {items.length} questions? You cannot modify
            answers once submitted.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => setConfirmSubmit(false)}
            >
              Keep Reviewing
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmitting || isSaving}
              onClick={() => void handleConfirmSubmit()}
            >
              {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
              Confirm Submission
            </Button>
          </div>
        </div>
      ) : null}

      {/* Question Navigator Pills */}
      <div className="flex flex-wrap gap-2" role="navigation" aria-label="Question navigator">
        {items.map((item, idx) => {
          const answered = hasSelectedAnswer(answersMap[item.question.id]);
          const flagged = Boolean(reviewMap[item.question.id]);
          const active = idx === currentIdx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setCurrentIdx(idx)}
              className={`h-8 min-w-8 rounded-md border px-2 text-xs font-medium transition-colors ${
                active
                  ? "border-sky-500 bg-sky-500/15 text-sky-700 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200"
                  : flagged
                    ? "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : answered
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border bg-card text-muted-foreground hover:border-sky-500/40"
              }`}
            >
              {idx + 1}
              {flagged ? "*" : ""}
            </button>
          );
        })}
      </div>

      {/* Active Question Card */}
      <Card>
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                Question {currentIdx + 1} / {items.length}
              </Badge>
              <Badge variant="secondary">{q.subject || q.category}</Badge>
              <Badge variant="outline" className="capitalize">
                {q.difficulty}
              </Badge>
              <Badge variant="outline">{q.marks} marks</Badge>
            </div>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                void handleAnswerChange(q.id, currentAnswer, !isMarked)
              }
              className={isMarked ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              {isMarked ? "Marked for Review" : "Mark for Review"}
            </Button>
          </div>
          <CardTitle
            data-testid="assessment-question-prompt"
            className="text-base font-medium leading-relaxed text-foreground"
          >
            {q.prompt}
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          {q.code_snippet ? (
            <pre className="overflow-x-auto rounded-lg border border-border bg-slate-900 p-3.5 font-mono text-xs text-sky-100 dark:bg-slate-950">
              <code>{q.code_snippet}</code>
            </pre>
          ) : null}

          {q.question_format === "mcq" || q.question_format === "code_output" ? (
            <div className="space-y-2" role="radiogroup" aria-label={`Options for question ${currentIdx + 1}`}>
              {q.options.map((opt) => {
                const selected = currentAnswer.key === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => void handleAnswerChange(q.id, { key: opt.key })}
                    className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                      selected
                        ? "border-sky-500 bg-sky-500/10 text-foreground"
                        : "border-border bg-muted/35 text-foreground/85 hover:border-sky-500/40"
                    }`}
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border bg-background text-xs font-semibold">
                      {opt.key}
                    </span>
                    <span>{opt.label}</span>
                    {selected ? (
                      <CheckCircle2 className="ml-auto h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : q.question_format === "multiple_select" ? (
            <div className="space-y-2" aria-label={`Multi-select options for question ${currentIdx + 1}`}>
              {q.options.map((opt) => {
                const selectedKeys = Array.isArray(currentAnswer.keys)
                  ? (currentAnswer.keys as string[])
                  : [];
                const checked = selectedKeys.includes(opt.key);
                const toggleKey = () => {
                  const next = checked
                    ? selectedKeys.filter((k) => k !== opt.key)
                    : [...selectedKeys, opt.key];
                  void handleAnswerChange(q.id, { keys: next });
                };
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={toggleKey}
                    className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                      checked
                        ? "border-sky-500 bg-sky-500/10 text-foreground"
                        : "border-border bg-muted/35 text-foreground/85 hover:border-sky-500/40"
                    }`}
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border bg-background text-xs font-semibold">
                      {opt.key}
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          ) : q.question_format === "numerical" ? (
            <div className="max-w-xs space-y-2">
              <Label htmlFor={`num-${q.id}`}>Numerical Answer</Label>
              <Input
                id={`num-${q.id}`}
                type="number"
                step="any"
                value={currentAnswer.value !== undefined ? String(currentAnswer.value) : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setAnswersMap((prev) => ({
                    ...prev,
                    [q.id]: val === "" ? {} : { value: val },
                  }));
                }}
                onBlur={() => void handleAnswerChange(q.id, answersMap[q.id] || {})}
                placeholder="Enter number..."
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor={`txt-${q.id}`}>
                {q.question_format === "sql_query" ? "SQL Query" : "Written Response"}
              </Label>
              <Textarea
                id={`txt-${q.id}`}
                rows={4}
                value={typeof currentAnswer.text === "string" ? currentAnswer.text : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setAnswersMap((prev) => ({ ...prev, [q.id]: { text: val } }));
                }}
                onBlur={() => void handleAnswerChange(q.id, answersMap[q.id] || {})}
                placeholder={
                  q.question_format === "sql_query"
                    ? "SELECT ... FROM ... GROUP BY ... HAVING ..."
                    : "Write a clear, concise answer..."
                }
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={currentIdx >= items.length - 1}
              onClick={() => setCurrentIdx((i) => Math.min(items.length - 1, i + 1))}
            >
              Next Question
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function AptitudeAssessment(props: Omit<AssessmentRunnerProps, "title">) {
  return <AssessmentRunner title="Aptitude Assessment" {...props} />;
}
