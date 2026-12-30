"use client";

import { AdminOperationsView } from "@/components/admin/admin-operations-view";

export default function AdminEvaluationsPage() {
  return (
    <AdminOperationsView
      resource="evaluations"
      title="AI Evaluations & Scoring Audits"
      description="Inspect completed, pending, and uncertain evaluation runs separated by rubric version."
      columns={[
        { key: "user_email", label: "Candidate" },
        { key: "target_role", label: "Role" },
        { key: "rubric_version", label: "Rubric" },
        { key: "status", label: "Status" },
        { key: "overall_score", label: "Score" },
        { key: "evaluator_model", label: "Model" },
        { key: "created_at", label: "Created" },
      ]}
    />
  );
}
