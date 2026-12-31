"use client";

import React from "react";
import { BookOpen, CheckSquare } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlacementFinalReport } from "@/types/placements";

export function PreparationPanel({
  plan,
  topics,
}: {
  plan: PlacementFinalReport["preparation_plan"];
  topics: string[];
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <CardTitle>Personalized Placement Preparation Plan</CardTitle>
        </div>
        <CardDescription>
          Prioritized study targets derived from your actual round scores and interview evaluations.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {topics.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Recommended Study Topics:</span>
            {topics.map((t) => (
              <Badge key={t} variant="secondary">
                {t}
              </Badge>
            ))}
          </div>
        ) : null}

        {plan.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Complete assessments or interviews in this drive to populate tailored preparation items.
          </p>
        ) : (
          <div className="space-y-3">
            {plan.map((item, idx) => (
              <div
                key={`${item.topic}-${idx}`}
                className="space-y-2 rounded-lg border border-border bg-muted/35 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{item.topic}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="capitalize">
                      {item.priority}
                    </Badge>
                    <Badge variant="secondary">{item.estimated_minutes} min</Badge>
                  </div>
                </div>
                <p className="text-muted-foreground">{item.practice_exercise}</p>
                {item.success_criteria ? (
                  <p className="flex items-start gap-1.5 text-emerald-700 dark:text-emerald-300">
                    <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{item.success_criteria}</span>
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
