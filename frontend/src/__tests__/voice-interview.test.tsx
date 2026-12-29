import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { VoiceInterviewPanel } from "@/components/interviews/voice-interview-panel";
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

describe("VoiceInterviewPanel", () => {
  it("renders permission check, AI speaking transcript, live partial/final transcript, and controls", async () => {
    const user = userEvent.setup();
    const onCheckDevices = vi.fn();
    const onToggleMic = vi.fn();
    const onRepeatQuestion = vi.fn();
    const onStopAiAudio = vi.fn();
    const onFinishAnswer = vi.fn();
    const onChangeCandidateFinalText = vi.fn();

    render(
      <VoiceInterviewPanel
        session={sampleSession}
        voiceState="ai_speaking"
        wsConnected={true}
        reconnectAttempt={0}
        micPermission="granted"
        micLabel="Microphone Array"
        speakerReady={true}
        browserSpeechSupported={true}
        selectedSttMode="local_vosk"
        onChangeSttMode={vi.fn()}
        autoListenAfterQuestion={true}
        onToggleAutoListen={vi.fn()}
        isMicMuted={false}
        audioLevel={0.42}
        silenceSeconds={0}
        isTabHidden={false}
        liveAiTranscript="Explain how Django"
        isAiSpeaking={true}
        activeTtsProvider="edge_tts"
        activeVoiceName="en-US-GuyNeural"
        candidateFinalText="I used atomic transactions"
        onChangeCandidateFinalText={onChangeCandidateFinalText}
        candidateInterimText="with row locks"
        transcriptHistory={[
          {
            id: "seg-1",
            interview_session: "session-voice-1",
            interview_turn_id: "turn-1",
            speaker: "ai",
            text: "Explain how Django transactions avoid race conditions.",
            timestamp: "2026-02-01T10:00:01Z",
            segment_type: "question",
            is_final: true,
            sequence_number: 1,
            created_at: "2026-02-01T10:00:01Z",
          },
        ]}
        voiceError={null}
        cameraEnabled={false}
        cameraStream={null}
        onCheckDevices={onCheckDevices}
        onToggleMic={onToggleMic}
        onRepeatQuestion={onRepeatQuestion}
        onStopAiAudio={onStopAiAudio}
        onFinishAnswer={onFinishAnswer}
        onToggleCamera={vi.fn()}
      />
    );

    expect(screen.getByText("Live Voice Connected")).toBeInTheDocument();
    expect(screen.getByText(/Mic:\s*Microphone Array/i)).toBeInTheDocument();
    expect(screen.getByText("Explain how Django")).toBeInTheDocument();
    expect(screen.getByText("with row locks")).toBeInTheDocument();
    expect(screen.getByText("Partial")).toBeInTheDocument();
    expect(screen.getByText("Speaking live")).toBeInTheDocument();
    expect(screen.getByTestId("mic-audio-meter")).toHaveStyle({ width: "42%" });
    expect(screen.getByLabelText("AI speaking audio activity")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /check mic & speakers/i }));
    expect(onCheckDevices).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /stop audio/i }));
    expect(onStopAiAudio).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /repeat question/i }));
    expect(onRepeatQuestion).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /mute mic/i }));
    expect(onToggleMic).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /finish answer/i }));
    expect(onFinishAnswer).toHaveBeenCalledTimes(1);
  });

  it("displays denied mic state and recoverable network error without losing candidate answer", () => {
    render(
      <VoiceInterviewPanel
        session={sampleSession}
        voiceState="reconnecting"
        wsConnected={false}
        reconnectAttempt={2}
        micPermission="denied"
        micLabel={null}
        speakerReady={true}
        browserSpeechSupported={false}
        selectedSttMode="local_vosk"
        onChangeSttMode={vi.fn()}
        autoListenAfterQuestion={false}
        onToggleAutoListen={vi.fn()}
        isMicMuted={true}
        audioLevel={0}
        silenceSeconds={0}
        isTabHidden={false}
        liveAiTranscript="Explain how Django transactions avoid race conditions."
        isAiSpeaking={false}
        activeTtsProvider="local_sapi"
        activeVoiceName="Microsoft David Desktop"
        candidateFinalText="Preserved answer text during disconnect"
        onChangeCandidateFinalText={vi.fn()}
        candidateInterimText=""
        transcriptHistory={[]}
        voiceError="Microphone permission was denied."
        cameraEnabled={false}
        cameraStream={null}
        onCheckDevices={vi.fn()}
        onToggleMic={vi.fn()}
        onRepeatQuestion={vi.fn()}
        onStopAiAudio={vi.fn()}
        onFinishAnswer={vi.fn()}
        onToggleCamera={vi.fn()}
      />
    );

    expect(screen.getByText("Reconnecting (2)")).toBeInTheDocument();
    expect(screen.getByText("Mic: Denied")).toBeInTheDocument();
    expect(screen.getByText("Microphone permission was denied.")).toBeInTheDocument();
    expect(screen.getByLabelText(/your interview answer/i)).toHaveValue(
      "Preserved answer text during disconnect"
    );
  });
});
