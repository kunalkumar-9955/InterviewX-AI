"use client";

import React from "react";

import { AssessmentRunner } from "@/components/placements/aptitude-assessment";
import type { AssessmentAnswerState } from "@/types/placements";

interface TechnicalAssessmentProps {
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

export function TechnicalAssessment(props: TechnicalAssessmentProps) {
  return <AssessmentRunner title="Technical Assessment" {...props} />;
}
