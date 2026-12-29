import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminProctoringReviewsPage from "@/app/admin/proctoring/page";
import { ConsentDialog } from "@/components/proctoring/consent-dialog";
import { IntegrityReport } from "@/components/proctoring/integrity-report";
import { ActiveProctoringStrip } from "@/components/proctoring/monitoring-indicator";
import { PreflightCheck } from "@/components/proctoring/preflight-check";
import { useBrowserMonitor } from "@/hooks/use-browser-monitor";
import { AuthContext } from "@/providers/auth-provider";
import { proctoringService } from "@/services/proctoring.service";
import type { User } from "@/types/auth";
import type {
  AdminReviewDetail,
  AdminReviewListItem,
  ProctoringEventInput,
  ProctoringPolicy,
  ProctoringSession,
} from "@/types/proctoring";

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/admin/proctoring",
  useParams: () => ({}),
}));

const samplePolicy: ProctoringPolicy = {
  id: "pol-1",
  name: "Strict Camera & Audio Proctoring",
  code: "strict-camera-mic",
  version: "1.0.0",
  assessment_scope: "placement_round",
  require_consent: true,
  require_camera: true,
  require_microphone: true,
  require_fullscreen: true,
  allow_browser_only_fallback: false,
  sensitivity: "balanced",
  auto_pause_on_high_risk: true,
  store_evidence_snapshots: false,
  retention_days: 30,
  disclosure_summary: "Local monitoring only; no raw frames saved.",
};

const sampleSession: ProctoringSession = {
  id: "ps-1",
  assessment_type: "aptitude",
  interview_session_id: null,
  placement_drive_id: "drv-1",
  placement_round_id: "rnd-1",
  status: "completed",
  consent_status: "accepted",
  camera_permission: "granted",
  microphone_permission: "granted",
  fullscreen_status: "entered",
  vision_model_status: "ready",
  audio_monitor_status: "active",
  monitoring_config: {
    require_camera: true,
    require_microphone: true,
    allow_browser_only_fallback: false,
  },
  browser_capabilities: { fullscreen_supported: true },
  risk_score: 22.0,
  risk_level: "moderate",
  risk_explanation: {
    explanation: "1 behavioral indicator recorded; 1 technical event excluded.",
  },
  review_status: "pending_review",
  warning_count: 1,
  technical_issue_count: 1,
  behavioral_event_count: 1,
  retention_policy_days: 30,
  retain_until: "2027-01-28T10:00:00Z",
  retention_purged_at: null,
  started_at: "2026-12-29T10:00:00Z",
  ended_at: "2026-12-29T10:15:00Z",
  created_at: "2026-12-29T10:00:00Z",
  updated_at: "2026-12-29T10:15:00Z",
  policy: samplePolicy,
  consent: null,
  candidate_review: null,
  appeals: [],
};

function renderWithUser(ui: React.ReactElement, user: User) {
  return render(
    <AuthContext.Provider
      value={{
        user,
        isLoading: false,
        isAuthenticated: true,
        login: vi.fn(),
        register: vi.fn(),
        logout: vi.fn(),
        refreshUser: vi.fn(),
        setUser: vi.fn(),
      }}
    >
      {ui}
    </AuthContext.Provider>
  );
}

function BrowserMonitorHarness({
  enabled,
  onEmit,
}: {
  enabled: boolean;
  onEmit: (ev: ProctoringEventInput) => void;
}) {
  useBrowserMonitor({
    enabled,
    sessionKey: "test-sess",
    onEmitEvent: onEmit,
  });
  return <div>Monitor Harness</div>;
}

describe("Phase 7 Proctoring UI, Sensors & Admin Review", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("enforces explicit checkbox consent before enabling accept and blocks strict preflight without camera/mic", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    render(
      <div>
        <ConsentDialog
          policy={samplePolicy}
          consentAccepted={false}
          isSubmitting={false}
          onAccept={onAccept}
        />
        <PreflightCheck
          session={sampleSession}
          cameraPermission="denied"
          microphonePermission="granted"
          visionStatus="unavailable"
          audioStatus="ready"
          isOnline={true}
          isFullscreenSupported={true}
          isChecking={false}
          onRunChecks={vi.fn()}
        />
      </div>
    );

    const acceptBtn = screen.getByRole("button", { name: /Accept & Enable Monitoring/i });
    expect(acceptBtn).toBeDisabled();
    expect(screen.getByText(/requires camera permission before starting/i)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox"));
    expect(acceptBtn).toBeEnabled();
    await user.click(acceptBtn);
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("records visibilitychange and cleans up browser listeners on unmount", () => {
    const onEmit = vi.fn();
    const { unmount } = render(<BrowserMonitorHarness enabled={true} onEmit={onEmit} />);

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    fireEvent(document, new Event("visibilitychange"));
    expect(onEmit).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "tab_hidden", verification_status: "confirmed" })
    );

    onEmit.mockClear();
    unmount();
    fireEvent(document, new Event("visibilitychange"));
    expect(onEmit).not.toHaveBeenCalled();
  });

  it("displays compact monitoring status, multiple-face warning, audio state, and integrity appeals", async () => {
    const user = userEvent.setup();
    const submitAppealSpy = vi
      .spyOn(proctoringService, "submitAppeal")
      .mockResolvedValue({
        id: "app-1",
        related_event_id: "ev-1",
        reason_category: "environment_noise",
        explanation: "Someone walked behind me briefly during the test.",
        status: "submitted",
        resolution_note: "",
        resolved_at: null,
        created_at: "2026-12-29T10:16:00Z",
        updated_at: "2026-12-29T10:16:00Z",
      });

    vi.spyOn(proctoringService, "getSummary").mockResolvedValue({
      session: sampleSession,
      events: [
        {
          id: "ev-1",
          event_type: "multiple_faces",
          category: "vision",
          classification: "behavioral_indicator",
          detection_source: "mediapipe_face_landmarker",
          verification_status: "confirmed",
          severity: "high",
          confidence: 0.9,
          duration_ms: 2000,
          occurred_at: "2026-12-29T10:05:00Z",
          sequence_number: 1,
          client_event_id: "mf-1",
          is_duplicate_suppressed: false,
          weight_applied: 18.0,
          warning_triggered: true,
          warning_level: "elevated",
          review_state: "unreviewed",
          related_assessment_label: "aptitude",
          metadata: { face_count: 2 },
        },
        {
          id: "ev-2",
          event_type: "camera_disconnected",
          category: "technical",
          classification: "technical_issue",
          detection_source: "mediapipe_face_landmarker",
          verification_status: "confirmed",
          severity: "low",
          confidence: 1.0,
          duration_ms: 0,
          occurred_at: "2026-12-29T10:06:00Z",
          sequence_number: 2,
          client_event_id: "cam-1",
          is_duplicate_suppressed: false,
          weight_applied: 0.0,
          warning_triggered: false,
          warning_level: "",
          review_state: "unreviewed",
          related_assessment_label: "aptitude",
          metadata: {},
        },
      ],
      disclaimer: "Automated proctoring indicators are never automatic proof of misconduct.",
    });

    render(
      <div>
        <ActiveProctoringStrip
          active={true}
          faceState="multiple_faces"
          faceCount={2}
          faceConfidence={0.91}
          audioState="multiple_voices_suspected"
          isFullscreen={true}
          cameraStream={null}
          attachVideoElement={vi.fn()}
          warning={{ level: "elevated", message: "Repeated focus alerts detected." }}
          onDismissWarning={vi.fn()}
        />
        <IntegrityReport proctoringSessionId="ps-1" />
      </div>
    );

    expect(screen.getByTestId("proctoring-face-status")).toHaveTextContent("Multiple Faces (2)");
    expect(screen.getByTestId("proctoring-audio-status")).toHaveTextContent(
      "Background Speech Indicator"
    );
    expect(screen.getByTestId("proctoring-warning-banner")).toHaveTextContent(
      "Repeated focus alerts detected."
    );

    expect(await screen.findByTestId("proctoring-integrity-report")).toBeInTheDocument();
    expect(screen.getByText(/Technical Issue \(0 penalty\)/i)).toBeInTheDocument();

    await user.type(
      screen.getByLabelText("Written Explanation"),
      "Someone walked behind my desk briefly while testing."
    );
    await user.click(screen.getByRole("button", { name: /Submit Appeal for Review/i }));

    await waitFor(() => expect(submitAppealSpy).toHaveBeenCalledTimes(1));
  });

  it("blocks non-staff users on admin console and lets staff admins resolve flagged reviews", async () => {
    const user = userEvent.setup();
    const regularUser: User = {
      id: "u-cand",
      full_name: "Regular Candidate",
      email: "cand@example.com",
      is_active: true,
      is_staff: false,
      date_joined: "2026-01-01T00:00:00Z",
      last_login: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      profile: {
        id: "p-1",
        profile_image: null,
        phone_number: "",
        education: "",
        current_role: "",
        bio: "",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    };

    const { unmount } = renderWithUser(<AdminProctoringReviewsPage />, regularUser);
    expect(
      screen.getByText(/Administrator privileges \(staff role\) are required/i)
    ).toBeInTheDocument();
    unmount();

    const adminUser: User = { ...regularUser, id: "u-admin", is_staff: true, email: "admin@example.com" };
    const queueItem: AdminReviewListItem = {
      id: "rev-1",
      session_id: "ps-1",
      status: "pending_review",
      candidate_name: "Alex Candidate",
      candidate_email: "alex@example.com",
      assessment_type: "aptitude",
      risk_score: 48.0,
      risk_level: "needs_human_review",
      behavioral_event_count: 2,
      technical_issue_count: 1,
      pending_appeals_count: 1,
      candidate_summary_note: "",
      final_decision: "",
      decided_at: null,
      updated_at: "2026-12-29T10:15:00Z",
    };
    const detailItem: AdminReviewDetail = {
      id: "rev-1",
      status: "pending_review",
      candidate_name: "Alex Candidate",
      candidate_email: "alex@example.com",
      candidate_summary_note: "",
      private_admin_notes: "",
      final_decision: "",
      decided_at: null,
      created_at: "2026-12-29T10:15:00Z",
      updated_at: "2026-12-29T10:15:00Z",
      session: sampleSession,
      events: [],
      appeals: [],
      risk_snapshots: [],
      audit_logs: [],
    };

    vi.spyOn(proctoringService, "listAdminReviews").mockResolvedValue([queueItem]);
    vi.spyOn(proctoringService, "getAdminReviewDetail").mockResolvedValue(detailItem);
    const resolveSpy = vi
      .spyOn(proctoringService, "resolveAdminReview")
      .mockResolvedValue({ ...detailItem, status: "cleared" });

    renderWithUser(<AdminProctoringReviewsPage />, adminUser);
    expect(await screen.findByTestId("admin-proctoring-review-panel")).toBeInTheDocument();
    await user.click(screen.getByText("Alex Candidate"));
    expect(await screen.findByTestId("admin-review-detail-card")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Save Review Decision/i }));
    await waitFor(() => expect(resolveSpy).toHaveBeenCalledTimes(1));
  });
});
