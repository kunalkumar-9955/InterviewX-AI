"use client";

import { AdminOperationsView } from "@/components/admin/admin-operations-view";

export default function AdminInterviewsPage() {
  return (
    <AdminOperationsView
      resource="interviews"
      title="Platform Interviews"
      description="Paginated operational visibility into active, paused, and completed candidate interview sessions."
      columns={[
        { key: "user_email", label: "Candidate" },
        { key: "target_role", label: "Target Role" },
        { key: "interview_type", label: "Type" },
        { key: "status", label: "Status" },
        { key: "question_count", label: "Questions" },
        { key: "created_at", label: "Created" },
      ]}
    />
  );
}
