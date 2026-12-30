"use client";

import { AdminOperationsView } from "@/components/admin/admin-operations-view";

export default function AdminResumesPage() {
  return (
    <AdminOperationsView
      resource="resumes"
      title="Platform Resumes"
      description="Monitor resume uploads, parsing health, and AI analysis completion status across accounts."
      columns={[
        { key: "user_email", label: "Candidate" },
        { key: "original_filename", label: "Filename" },
        { key: "file_type", label: "Format" },
        { key: "processing_status", label: "Extraction" },
        { key: "analysis_status", label: "AI Analysis" },
        { key: "created_at", label: "Uploaded" },
      ]}
    />
  );
}
