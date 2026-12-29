"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Lightbulb,
  Quote,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { QuestionEvaluationItem } from "@/types/evaluation";

interface QuestionEvaluationAccordionProps {
  questions: QuestionEvaluationItem[];
}

const ANSWER_STATUS_BADGE: Record<
  QuestionEvaluationItem["answer_status"],
  { label: string; variant: "success" | "warning" | "secondary" | "destructive" }
> = {
  answered: { label: "Answered", variant: "success" },
  incomplete: { label: "Brief / Incomplete", variant: "warning" },
  unanswered: { label: "Unanswered", variant: "secondary" },
  uncertain_transcript: { label: "Uncertain Transcript", variant: "warning" },
};

export function QuestionEvaluationAccordion({ questions }: QuestionEvaluationAccordionProps) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (questions[0]) {
      initial[questions[0].id] = true;
    }
    return initial;
  });

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <Card className="bg-slate-900/60" data-testid="question-evaluation-accordion">
      <CardHeader>
        <CardTitle>Question-Wise Answer Analysis ({questions.length})</CardTitle>
        <CardDescription>
          Independent rubric scoring and transcript-grounded feedback for every question.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {questions.length === 0 ? (
          <p className="text-sm text-slate-400">No question evaluations available.</p>
        ) : (
          questions.map((q) => {
            const isOpen = Boolean(openIds[q.id]);
            const statusCfg = ANSWER_STATUS_BADGE[q.answer_status];

            return (
              <div
                key={q.id}
                className="overflow-hidden rounded-xl border border-slate-800/90 bg-slate-950/60"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleItem(q.id)}
                  className="flex w-full items-start justify-between gap-3 p-4 text-left transition-colors hover:bg-slate-900/70"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                        Q{q.turn_number} &bull; {q.topic || q.question_type}
                      </span>
                      <Badge variant={statusCfg.variant}>{statusCfg.label}</Badge>
                      <Badge variant="outline" className="capitalize">
                        {q.difficulty}
                      </Badge>
                    </div>
                    <p className="text-sm font-medium text-slate-100">{q.question_text}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <Badge variant={q.overall_question_score !== null ? "secondary" : "outline"}>
                      {q.overall_question_score !== null
                        ? `${q.overall_question_score.toFixed(1)} / 100`
                        : "Not Scored"}
                    </Badge>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    )}
                  </div>
                </button>

                {isOpen ? (
                  <div className="space-y-4 border-t border-slate-800/80 p-4">
                    {q.is_uncertain ? (
                      <div
                        role="status"
                        className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
                      >
                        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                        <span>
                          Uncertain evaluation:{" "}
                          {q.uncertainty_reason ||
                            "Transcript confidence was low; treat this score as provisional."}
                        </span>
                      </div>
                    ) : null}

                    {/* Verbatim Candidate Answer */}
                    <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5">
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                        Candidate Answer (Persisted Transcript)
                      </p>
                      <p className="whitespace-pre-wrap text-sm text-slate-200">
                        {q.candidate_answer || "No candidate answer recorded for this question."}
                      </p>
                    </div>

                    {/* Dimension Breakdown */}
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {Object.entries(q.scores).map(([dimKey, dimVal]) => (
                        <div
                          key={dimKey}
                          className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium capitalize text-slate-200">
                              {dimKey.replace(/_/g, " ")}
                            </span>
                            <span className="font-semibold text-sky-300">
                              {dimVal.applicable && dimVal.score !== null
                                ? `${dimVal.score.toFixed(0)}/100`
                                : "N/A"}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">{dimVal.reason}</p>
                        </div>
                      ))}
                    </div>

                    {/* Strengths & Missing Info */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>What You Did Well</span>
                        </div>
                        {q.strengths.length > 0 ? (
                          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-200">
                            {q.strengths.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-500">None recorded.</p>
                        )}
                      </div>

                      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Missing / Gaps</span>
                        </div>
                        {q.missing_concepts.length > 0 || q.weaknesses.length > 0 ? (
                          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-200">
                            {q.weaknesses.map((w, i) => (
                              <li key={`w-${i}`}>{w}</li>
                            ))}
                            {q.missing_concepts.map((m, i) => (
                              <li key={`m-${i}`}>Missing concept: {m}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-500">No major gaps flagged.</p>
                        )}
                      </div>
                    </div>

                    {/* Factual Errors */}
                    {q.factual_errors.length > 0 ? (
                      <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs">
                        <p className="mb-1.5 font-semibold uppercase tracking-wider text-red-300">
                          Technical Corrections
                        </p>
                        <ul className="space-y-2 text-slate-200">
                          {q.factual_errors.map((fe, idx) => (
                            <li key={idx}>
                              <span className="font-medium text-red-200">Observed:</span> {fe.claim}{" "}
                              <span className="font-medium text-emerald-300">Correction:</span>{" "}
                              {fe.correction}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {/* Suggested Better Answer */}
                    {q.suggested_answer ? (
                      <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3.5">
                        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
                          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Suggested Stronger Answer</span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-200">{q.suggested_answer}</p>
                      </div>
                    ) : null}

                    {/* Evidence & Recommended Topics */}
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      {q.evidence.length > 0 ? (
                        <div className="flex-1 space-y-1">
                          <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            <Quote className="h-3 w-3" aria-hidden="true" />
                            <span>Supporting Transcript Evidence</span>
                          </div>
                          <ul className="space-y-1 text-xs italic text-slate-300">
                            {q.evidence.map((ev, i) => (
                              <li key={i}>&ldquo;{ev}&rdquo;</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {q.recommended_topics.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 sm:max-w-xs sm:justify-end">
                          {q.recommended_topics.map((topic, i) => (
                            <Badge key={i} variant="outline" className="text-[11px]">
                              {topic}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
