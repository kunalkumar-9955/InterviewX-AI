import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ActiveInterviewStudio } from "@/components/interviews/active-interview-studio";
import {
  mergeTranscriptWithoutOverlap,
  resampleMonoFloat32ToInt16,
} from "@/lib/interview-media";
import type { InterviewSessionDetail } from "@/types/interview";

const sampleSession: InterviewSessionDetail = {
  id: "session-voice-1",
  interview_type: "technical",
  persona: "technical_interviewer",
  target_role: "Backend Engineer",
  experience_level: "mid",
  duration_minutes: 20,
  initial_difficulty: "medium",
  current_difficulty: "medium",
  status: "active",
  current_stage: "technical",
  question_count: 1,
  max_questions: 6,
  resume_id: null,
  resume_filename: null,
  started_at: "2026-02-01T10:00:00Z",
  paused_at: null,
  ended_at: null,
  created_at: "2026-02-01T10:00:00Z",
  updated_at: "2026-02-01T10:00:00Z",
  focus_topics: ["Django"],
  current_question: "Explain how Django transactions avoid race conditions.",
  current_question_type: "technical",
  current_topic: "Concurrency",
  topics_covered: [],
  topics_remaining: ["Caching"],
  follow_up_count: 0,
  is_processing_turn: false,
  last_error: "",
  has_pending_answer: false,
  turns: [],
  evaluation_summary: null,
};

function renderStudio(overrides: Partial<React.ComponentProps<typeof ActiveInterviewStudio>> = {}) {
  return render(
    <ActiveInterviewStudio
      session={sampleSession}
      candidateName="Priya Sharma"
      voiceState="ai_speaking"
      wsConnected={true}
      reconnectAttempt={0}
      micPermission="granted"
      micLabel="Realtek Microphone Array"
      micInputWarning={null}
      isMicMuted={false}
      speechDetected={false}
      audioLevel={0.42}
      aiAudioLevel={0.6}
      silenceThresholdMs={2000}
      silenceCountdownMs={0}
      liveAiTranscript="Explain how Django"
      isAiSpeaking={true}
      voiceError={null}
      turnError={null}
      isFullscreen={true}
      fullscreenExitedAt={null}
      fullscreenError={null}
      isMutatingStatus={false}
      isSubmittingAnswer={false}
      confirmEnd={false}
      candidateFinalText="I used atomic transactions"
      candidateInterimText="with row locks"
      onChangeCandidateFinalText={vi.fn()}
      onEnterFullscreen={vi.fn()}
      onToggleMic={vi.fn()}
      onPause={vi.fn()}
      onResume={vi.fn()}
      onRequestEndConfirm={vi.fn()}
      onCancelEndConfirm={vi.fn()}
      onConfirmEnd={vi.fn()}
      onSubmitRecoveryAnswer={vi.fn()}
      onRetryPendingTurn={vi.fn()}
      {...overrides}
    />
  );
}

describe("ActiveInterviewStudio & Audio Processing", () => {
  it("renders distraction-free studio with two participants and hides navigation, history, and unnecessary buttons", async () => {
    const user = userEvent.setup();
    const onToggleMic = vi.fn();
    const onRequestEndConfirm = vi.fn();

    renderStudio({ onToggleMic, onRequestEndConfirm });

    expect(screen.getByTestId("active-interview-studio")).toBeInTheDocument();
    expect(screen.getByText("Backend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Question 1 of 6")).toBeInTheDocument();
    expect(screen.getByLabelText("Elapsed interview time")).toBeInTheDocument();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("Fullscreen Active")).toBeInTheDocument();

    expect(screen.getByText("Technical Interviewer")).toBeInTheDocument();
    expect(screen.getByText("Priya Sharma")).toBeInTheDocument();
    expect(screen.getByText("Realtek Microphone Array")).toBeInTheDocument();
    expect(screen.getByText("Explain how Django")).toBeInTheDocument();
    expect(screen.getByText("with row locks")).toBeInTheDocument();
    expect(screen.getByText("Speaking live")).toBeInTheDocument();
    expect(screen.getAllByText("AI Speaking").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("mic-audio-meter")).toHaveStyle({ width: "42%" });
    expect(screen.getByLabelText("AI speaking audio activity")).toBeInTheDocument();

    // Distraction-free assertions: zero navbar, conversation history, settings, repeat, or manual submit buttons
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByText(/conversation history/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /finish answer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^submit answer$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /exit fullscreen/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /repeat question/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /check mic/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /mute mic/i }));
    expect(onToggleMic).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /end interview/i }));
    expect(onRequestEndConfirm).toHaveBeenCalledTimes(1);
  });

  it("displays Speech Detected, Processing Answer, and Answer Submitted states accurately", () => {
    const { rerender } = render(
      <ActiveInterviewStudio
        session={sampleSession}
        candidateName="Priya Sharma"
        voiceState="speech_detected"
        wsConnected={true}
        reconnectAttempt={0}
        micPermission="granted"
        micLabel="Realtek Microphone Array"
        micInputWarning={null}
        isMicMuted={false}
        speechDetected={true}
        audioLevel={0.3}
        aiAudioLevel={0}
        silenceThresholdMs={2000}
        silenceCountdownMs={1100}
        liveAiTranscript="Explain how Django"
        isAiSpeaking={false}
        voiceError={null}
        turnError={null}
        isFullscreen={true}
        fullscreenExitedAt={null}
        fullscreenError={null}
        isMutatingStatus={false}
        isSubmittingAnswer={false}
        confirmEnd={false}
        candidateFinalText="I implemented JWT"
        candidateInterimText=""
        onChangeCandidateFinalText={vi.fn()}
        onEnterFullscreen={vi.fn()}
        onToggleMic={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onRequestEndConfirm={vi.fn()}
        onCancelEndConfirm={vi.fn()}
        onConfirmEnd={vi.fn()}
        onSubmitRecoveryAnswer={vi.fn()}
        onRetryPendingTurn={vi.fn()}
      />
    );

    expect(screen.getAllByText("Speech Detected").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Finalizing in 1\.1s/i)).toBeInTheDocument();

    rerender(
      <ActiveInterviewStudio
        session={sampleSession}
        candidateName="Priya Sharma"
        voiceState="answer_submitted"
        wsConnected={true}
        reconnectAttempt={0}
        micPermission="granted"
        micLabel="Realtek Microphone Array"
        micInputWarning={null}
        isMicMuted={true}
        speechDetected={false}
        audioLevel={0}
        aiAudioLevel={0}
        silenceThresholdMs={2000}
        silenceCountdownMs={0}
        liveAiTranscript="Explain how Django"
        isAiSpeaking={false}
        voiceError={null}
        turnError={null}
        isFullscreen={true}
        fullscreenExitedAt={null}
        fullscreenError={null}
        isMutatingStatus={false}
        isSubmittingAnswer={false}
        confirmEnd={false}
        candidateFinalText="I implemented JWT"
        candidateInterimText=""
        onChangeCandidateFinalText={vi.fn()}
        onEnterFullscreen={vi.fn()}
        onToggleMic={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onRequestEndConfirm={vi.fn()}
        onCancelEndConfirm={vi.fn()}
        onConfirmEnd={vi.fn()}
        onSubmitRecoveryAnswer={vi.fn()}
        onRetryPendingTurn={vi.fn()}
      />
    );
    expect(screen.getByText("Answer submitted automatically.")).toBeInTheDocument();
  });

  it("reveals recovery submission input only when an error or denied mic occurs", async () => {
    const user = userEvent.setup();
    const onSubmitRecoveryAnswer = vi.fn();

    renderStudio({
      voiceState: "recognition_error",
      wsConnected: false,
      reconnectAttempt: 2,
      micPermission: "denied",
      micLabel: null,
      isMicMuted: true,
      candidateFinalText: "Preserved answer text during disconnect",
      voiceError: "Microphone permission was denied.",
      onSubmitRecoveryAnswer,
    });

    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(screen.getAllByText("Recognition Error").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Microphone denied")).toBeInTheDocument();
    expect(screen.getByText("Microphone permission was denied.")).toBeInTheDocument();
    expect(screen.getByLabelText(/recovery interview answer/i)).toHaveValue(
      "Preserved answer text during disconnect"
    );

    await user.click(screen.getByRole("button", { name: /submit recovery answer/i }));
    expect(onSubmitRecoveryAnswer).toHaveBeenCalledWith("Preserved answer text during disconnect");
  });

  it("anti-aliases downsampled PCM16 audio and removes cumulative prefix duplication cleanly", () => {
    const srcRate = 48000;
    const len = 4800;
    const sine = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      sine[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / srcRate);
    }
    const down = resampleMonoFloat32ToInt16(sine, srcRate, 16000);
    expect(down.length).toBe(1600);
    const maxSample = Math.max(...Array.from(down, (v) => Math.abs(v)));
    expect(maxSample).toBeGreaterThan(12000);
    expect(maxSample).toBeLessThan(18000);

    const merged1 = mergeTranscriptWithoutOverlap(
      "hello my name is kunal",
      "hello my name is kunal i am a student"
    );
    expect(merged1.committed).toBe("hello my name is kunal");
    expect(merged1.suffix).toBe("i am a student");
    expect(merged1.combined).toBe("hello my name is kunal i am a student");
  });
});
