import { Badge } from "@/components/ui/badge";
import type { InterviewPersona, InterviewStatus, InterviewType } from "@/types/interview";

export const PERSONA_LABELS: Record<InterviewPersona, string> = {
  friendly_hr: "Friendly HR",
  strict_hr: "Strict HR",
  technical_interviewer: "Technical Interviewer",
  senior_engineer: "Senior Engineer",
};

export const INTERVIEW_TYPE_LABELS: Record<InterviewType, string> = {
  hr: "HR",
  technical: "Technical",
  behavioral: "Behavioral",
  mixed: "Mixed",
};

export function InterviewStatusBadge({ status }: { status: InterviewStatus }) {
  switch (status) {
    case "active":
      return <Badge variant="success">Active</Badge>;
    case "paused":
      return (
        <Badge className="border-amber-500/40 bg-amber-500/10 text-amber-300">
          Paused
        </Badge>
      );
    case "completed":
      return <Badge variant="default">Completed</Badge>;
    case "cancelled":
      return (
        <Badge className="border-red-500/40 bg-red-500/10 text-red-300">
          Cancelled
        </Badge>
      );
    case "draft":
    default:
      return <Badge variant="secondary">Draft</Badge>;
  }
}
