"use client";

import { AdminOperationsView } from "@/components/admin/admin-operations-view";

export default function AdminPlacementsPage() {
  return (
    <AdminOperationsView
      resource="placements"
      title="Company Placement Drives"
      description="Inspect multi-round placement simulator drives, eligibility outcomes, and completion status."
      columns={[
        { key: "user_email", label: "Candidate" },
        { key: "company_name", label: "Company" },
        { key: "role_title", label: "Role" },
        { key: "eligibility_status", label: "Eligibility" },
        { key: "status", label: "Status" },
        { key: "final_outcome", label: "Outcome" },
        { key: "created_at", label: "Created" },
      ]}
    />
  );
}
