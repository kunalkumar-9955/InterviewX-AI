import { Badge } from "@/components/ui/badge";
import type { ResumeAnalysisStatus, ResumeProcessingStatus } from "@/types/resume";

export function ProcessingStatusBadge({ status }: { status: ResumeProcessingStatus }) {
  switch (status) {
    case "completed":
      return <Badge variant="success">Extracted</Badge>;
    case "processing":
      return <Badge variant="default">Processing</Badge>;
    case "uploaded":
      return <Badge variant="secondary">Uploaded</Badge>;
    case "failed":
      return (
        <Badge className="border-red-500/40 bg-red-500/10 text-red-300">
          Extraction Failed
        </Badge>
      );
  }
}

export function AnalysisStatusBadge({ status }: { status: ResumeAnalysisStatus }) {
  switch (status) {
    case "completed":
      return <Badge variant="success">AI Analysis Ready</Badge>;
    case "pending":
      return <Badge variant="secondary">AI Pending</Badge>;
    case "unavailable":
      return (
        <Badge className="border-amber-500/40 bg-amber-500/10 text-amber-300">
          AI Unavailable
        </Badge>
      );
    case "failed":
      return (
        <Badge className="border-red-500/40 bg-red-500/10 text-red-300">
          AI Failed
        </Badge>
      );
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
