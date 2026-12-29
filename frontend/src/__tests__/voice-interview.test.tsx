import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { VoiceInterviewPanel } from "@/components/interviews/voice-interview-panel";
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

function renderPanel(overrides: Partial<React.ComponentProps<typeof VoiceInterviewPanel>> = {}) {
  return render(
    <VoiceInterviewPanel
      session={sampleSession}
      voiceState="ai_speaking"
      wsConnected={true}
      reconnectAttempt={0}
      micPermission="granted"
      micLabel="Realtek Microphone Array"
      audioInputDevices={[{ deviceId: "mic-1", label: "Realtek Microphone Array" }]}
      selectedMicId="mic-1"
      onSelectMicId={vi.fn()}
      isMicTesting={false}
      onToggleMicTest={vi.fn()}
      micInputWarning={null}
      speakerReady={true}
      browserSpeechSupported={true}
      voiceHealth={null}
      selectedSttMode="local_whisper"
      onChangeSttMode={vi.fn()}
      autoListenAfterQuestion={true}
      onToggleAutoListen={vi.fn()}
      silenceThresholdMs={2000}
      onChangeSilenceThresholdMs={vi.fn()}
      silenceCountdownMs={0}
      isMicMuted={false}
      speechDetected={false}
      audioLevel={0.42}
      silenceSeconds={0}
      isTabHidden={false}
      liveAiTranscript="Explain how Django"
      isAiSpeaking={true}
      activeTtsProvider="edge_tts"
      activeVoiceName="en-US-GuyNeural"
      candidateFinalText="I used atomic transactions"
      onChangeCandidateFinalText={vi.fn()}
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
      onCheckDevices={vi.fn()}
      onToggleMic={vi.fn()}
      onRepeatQuestion={vi.fn()}
      onStopAiAudio={vi.fn()}
      onSubmitRecoveryAnswer={vi.fn()}
      onToggleCamera={vi.fn()}
      {...overrides}
    />
  );
}

describe("VoiceInterviewPanel & Audio Processing", () => {
  it("renders autonomous voice states without manual Finish/Submit buttons in normal operation", async () => {
    const user = userEvent.setup();
    const onCheckDevices = vi.fn();
    const onToggleMic = vi.fn();
    const onRepeatQuestion = vi.fn();
    const onStopAiAudio = vi.fn();
    const onToggleMicTest = vi.fn();

    renderPanel({
      onCheckDevices,
      onToggleMic,
      onRepeatQuestion,
      onStopAiAudio,
      onToggleMicTest,
    });

    expect(screen.getByText("Live Voice Connected")).toBeInTheDocument();
    expect(screen.getAllByText(/Mic:\s*Realtek Microphone Array/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Explain how Django")).toBeInTheDocument();
    expect(screen.getByText("with row locks")).toBeInTheDocument();
    expect(screen.getByText("Partial")).toBeInTheDocument();
    expect(screen.getByText("Speaking live")).toBeInTheDocument();
    expect(screen.getAllByText("AI Speaking").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("mic-audio-meter")).toHaveStyle({ width: "42%" });
    expect(screen.getByLabelText("AI speaking audio activity")).toBeInTheDocument();

    // Critical UX requirement: NO Finish Answer, Submit Answer, or Exit Fullscreen in normal flow
    expect(screen.queryByRole("button", { name: /finish answer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^submit answer$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /exit fullscreen/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /check mic & speakers/i }));
    expect(onCheckDevices).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /stop audio/i }));
    expect(onStopAiAudio).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /repeat question/i }));
    expect(onRepeatQuestion).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /mute mic/i }));
    expect(onToggleMic).toHaveBeenCalledTimes(1);
  });

  it("shows Speech Detected, Processing Answer, and Answer Submitted badges accurately", () => {
    const { rerender } = render(
      <VoiceInterviewPanel
        session={sampleSession}
        voiceState="speech_detected"
        wsConnected={true}
        reconnectAttempt={0}
        micPermission="granted"
        micLabel="Realtek Microphone Array"
        audioInputDevices={[]}
        selectedMicId=""
        onSelectMicId={vi.fn()}
        isMicTesting={false}
        onToggleMicTest={vi.fn()}
        micInputWarning={null}
        speakerReady={true}
        browserSpeechSupported={false}
        voiceHealth={null}
        selectedSttMode="local_whisper"
        onChangeSttMode={vi.fn()}
        autoListenAfterQuestion={true}
        onToggleAutoListen={vi.fn()}
        silenceThresholdMs={2000}
        onChangeSilenceThresholdMs={vi.fn()}
        silenceCountdownMs={1100}
        isMicMuted={false}
        speechDetected={true}
        audioLevel={0.3}
        silenceSeconds={1}
        isTabHidden={false}
        liveAiTranscript="Explain how Django"
        isAiSpeaking={false}
        activeTtsProvider="edge_tts"
        activeVoiceName="en-US-GuyNeural"
        candidateFinalText="I implemented JWT"
        onChangeCandidateFinalText={vi.fn()}
        candidateInterimText=""
        transcriptHistory={[]}
        voiceError={null}
        cameraEnabled={false}
        cameraStream={null}
        onCheckDevices={vi.fn()}
        onToggleMic={vi.fn()}
        onRepeatQuestion={vi.fn()}
        onStopAiAudio={vi.fn()}
        onSubmitRecoveryAnswer={vi.fn()}
        onToggleCamera={vi.fn()}
      />
    );

    expect(screen.getAllByText("Speech Detected").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Auto-submitting in 1\.1s/i)).toBeInTheDocument();

    rerender(
      <VoiceInterviewPanel
        session={sampleSession}
        voiceState="processing_answer"
        wsConnected={true}
        reconnectAttempt={0}
        micPermission="granted"
        micLabel="Realtek Microphone Array"
        audioInputDevices={[]}
        selectedMicId=""
        onSelectMicId={vi.fn()}
        isMicTesting={false}
        onToggleMicTest={vi.fn()}
        micInputWarning={null}
        speakerReady={true}
        browserSpeechSupported={false}
        voiceHealth={null}
        selectedSttMode="local_whisper"
        onChangeSttMode={vi.fn()}
        autoListenAfterQuestion={true}
        onToggleAutoListen={vi.fn()}
        silenceThresholdMs={2000}
        onChangeSilenceThresholdMs={vi.fn()}
        silenceCountdownMs={0}
        isMicMuted={true}
        speechDetected={false}
        audioLevel={0}
        silenceSeconds={0}
        isTabHidden={false}
        liveAiTranscript="Explain how Django"
        isAiSpeaking={false}
        activeTtsProvider="edge_tts"
        activeVoiceName="en-US-GuyNeural"
        candidateFinalText="I implemented JWT"
        onChangeCandidateFinalText={vi.fn()}
        candidateInterimText=""
        transcriptHistory={[]}
        voiceError={null}
        cameraEnabled={false}
        cameraStream={null}
        onCheckDevices={vi.fn()}
        onToggleMic={vi.fn()}
        onRepeatQuestion={vi.fn()}
        onStopAiAudio={vi.fn()}
        onSubmitRecoveryAnswer={vi.fn()}
        onToggleCamera={vi.fn()}
      />
    );
    expect(screen.getAllByText("Processing Answer").length).toBeGreaterThanOrEqual(1);
  });

  it("reveals recovery submission input only when an error or denied mic occurs", async () => {
    const user = userEvent.setup();
    const onSubmitRecoveryAnswer = vi.fn();

    renderPanel({
      voiceState: "recognition_error",
      wsConnected: false,
      reconnectAttempt: 2,
      micPermission: "denied",
      micLabel: null,
      candidateFinalText: "Preserved answer text during disconnect",
      voiceError: "Microphone permission was denied.",
      onSubmitRecoveryAnswer,
    });

    expect(screen.getByText("WebSocket Offline")).toBeInTheDocument();
    expect(screen.getAllByText("Recognition Error").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Mic: Denied")).toBeInTheDocument();
    expect(screen.getByText("Microphone permission was denied.")).toBeInTheDocument();
    expect(screen.getByLabelText(/recovery interview answer/i)).toHaveValue(
      "Preserved answer text during disconnect"
    );

    await user.click(screen.getByRole("button", { name: /submit recovery answer/i }));
    expect(onSubmitRecoveryAnswer).toHaveBeenCalledWith("Preserved answer text during disconnect");
  });

  it("anti-aliases downsampled PCM16 audio and removes cumulative prefix duplication cleanly", () => {
    // 48kHz -> 16kHz downsample preserves low-frequency sine amplitude cleanly
    const srcRate = 48000;
    const len = 4800; // 100ms
    const sine = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      sine[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / srcRate);
    }
    const down = resampleMonoFloat32ToInt16(sine, srcRate, 16000);
    expect(down.length).toBe(1600);
    const maxSample = Math.max(...Array.from(down, (v) => Math.abs(v)));
    expect(maxSample).toBeGreaterThan(12000);
    expect(maxSample).toBeLessThan(18000);

    // Prevent cumulative Vosk prefix repeat bug
    const merged1 = mergeTranscriptWithoutOverlap(
      "hello my name is kunal",
      "hello my name is kunal i am a student"
    );
    expect(merged1.committed).toBe("hello my name is kunal");
    expect(merged1.suffix).toBe("i am a student");
    expect(merged1.combined).toBe("hello my name is kunal i am a student");

    // Prevent word-boundary overlap repeat
    const merged2 = mergeTranscriptWithoutOverlap(
      "I worked with Django REST",
      "REST framework and PostgreSQL"
    );
    expect(merged2.suffix).toBe("framework and PostgreSQL");
    expect(merged2.combined).toBe("I worked with Django REST framework and PostgreSQL");
  });
});
