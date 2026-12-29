"use client";

import React from "react";
import { BookOpen, CheckSquare, Clock, Target } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ImprovementPlan } from "@/types/evaluation";

interface ImprovementPlanPanelProps {
  plan: ImprovementPlan | null;
}

const PRIORITY_BADGE: Record<"high" | "medium" | "low", "destructive" | "warning" | "secondary"> = {
  high: "destructive",
  medium: "warning",
  low: "secondary",
};

export function ImprovementPlanPanel({ plan }: ImprovementPlanPanelProps) {
  const items = plan?.items ?? [];

  return (
    <Card className="bg-slate-900/60" data-testid="improvement-plan-panel">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <CardTitle>Personalized Learning Plan</CardTitle>
          </div>
          {plan && plan.estimated_total_minutes > 0 ? (
            <Badge variant="outline" className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Est. {plan.estimated_total_minutes} min total
            </Badge>
          ) : null}
        </div>
        <CardDescription>
          Prioritized study activities and hands-on exercises tied directly to your observed gaps.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {plan && plan.recommended_focus.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400">Priority Focus:</span>
            {plan.recommended_focus.map((topic, idx) => (
              <Badge key={idx} variant="secondary">
                {topic}
              </Badge>
            ))}
          </div>
        ) : null}

        {items.length === 0 ? (
          <p className="text-sm text-slate-400">
            No specific learning plan items were generated for this session.
          </p>
        ) : (
          <div className="space-y-3">
            {items.map((item, idx) => (
              <div
                key={`${item.topic}-${idx}`}
                className="space-y-3 rounded-xl border border-slate-800/90 bg-slate-950/60 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">{item.topic}</h3>
                    <Badge variant={PRIORITY_BADGE[item.priority]} className="capitalize">
                      {item.priority} priority
                    </Badge>
                    <Badge variant="outline">Turn {item.turn_number}</Badge>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {item.estimated_minutes} min
                  </Badge>
                </div>

                <p className="text-xs text-slate-300">{item.reason}</p>

                <div className="grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3">
                    <p className="mb-1 font-semibold uppercase tracking-wider text-slate-400">
                      Observed Gap
                    </p>
                    <p className="text-slate-200">{item.observed_weakness}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Related question: {item.related_question}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3">
                    <div className="mb-1 flex items-center gap-1 font-semibold uppercase tracking-wider text-slate-400">
                      <Target className="h-3 w-3 text-sky-400" aria-hidden="true" />
                      <span>Learning Objectives</span>
                    </div>
                    <ul className="list-disc space-y-1 pl-4 text-slate-200">
                      {item.learning_objectives.map((obj, oIdx) => (
                        <li key={oIdx}>{obj}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                    <p className="mb-1 font-semibold uppercase tracking-wider text-sky-300">
                      Study &amp; Practice Exercise
                    </p>
                    <p className="text-slate-200">{item.study_activity}</p>
                    <p className="mt-1.5 text-slate-300">
                      <span className="font-medium text-slate-100">Practice:</span>{" "}
                      {item.practice_exercise}
                    </p>
                  </div>

                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <div className="mb-1 flex items-center gap-1 font-semibold uppercase tracking-wider text-emerald-300">
                      <CheckSquare className="h-3 w-3" aria-hidden="true" />
                      <span>Success Criteria</span>
                    </div>
                    <p className="text-slate-200">{item.success_criteria}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
