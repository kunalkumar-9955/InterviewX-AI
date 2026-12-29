import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { chromium, expect, test } from "@playwright/test";

function generateSpokenAnswerWav(targetPath: string): void {
  const rawWav = path.join(os.tmpdir(), `ivx_raw_${Date.now()}.wav`).replace(/'/g, "''");
  const script = `
    Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try { $s.SelectVoice('Microsoft David Desktop') } catch {}
    $s.Rate = -1
    $s.SetOutputToWaveFile('${rawWav}')
    $s.Speak('In my backend project I used Django and Python with PostgreSQL transactions and row locks to prevent race conditions.')
    $s.Dispose()
  `;
  execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Sta", "-Command", script], {
    stdio: "ignore",
  });
  // Append 2 seconds of silence to the RIFF PCM WAV so Vosk triggers endpoint finalization cleanly
  const buf = fs.readFileSync(rawWav);
  fs.unlinkSync(rawWav);
  const sampleRate = buf.readUInt32LE(24);
  const blockAlign = buf.readUInt16LE(32);
  const silenceBytes = Buffer.alloc(sampleRate * blockAlign * 2);
  const out = Buffer.concat([buf, silenceBytes]);
  out.writeUInt32LE(out.length - 8, 4);
  // Update 'data' chunk size if at standard offset 40
  if (out.toString("ascii", 36, 40) === "data") {
    out.writeUInt32LE(out.length - 44, 40);
  }
  fs.writeFileSync(targetPath, out);
}

test.describe("InterviewX AI Phase 4 Real-Time Voice & Speech E2E Flow", () => {
  test("check mic & speakers, connect WebSocket, hear AI TTS, stream spoken WAV to Vosk STT, finish answer, and complete interview", async ({
    request,
    baseURL,
  }) => {
    test.setTimeout(240000);

    const wavPath = path.join(os.tmpdir(), `ivx_voice_e2e_${Date.now()}.wav`);
    generateSpokenAnswerWav(wavPath);

    const browser = await chromium.launch({
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-audio-capture=${wavPath}`,
      ],
    });

    try {
      const context = await browser.newContext({
        baseURL: baseURL || "http://127.0.0.1:3000",
        permissions: ["microphone"],
      });
      const page = await context.newPage();

      const pageErrors: Error[] = [];
      const serverErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err));
      page.on("response", (res) => {
        if (res.status() >= 500) {
          serverErrors.push(`${res.status()} ${res.url()}`);
        }
      });

      const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const email = `voice.e2e.${suffix}@example.com`;
      const password = "StrongPassword123!";
      const apiBase = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:8000/api/v1";

      const regRes = await request.post(`${apiBase}/auth/register/`, {
        data: {
          full_name: "Voice Candidate",
          email,
          password,
          confirm_password: password,
        },
      });
      expect(regRes.status()).toBe(201);

      const loginRes = await request.post(`${apiBase}/auth/login/`, {
        data: { email, password },
      });
      expect(loginRes.status()).toBe(200);
      const accessToken = (await loginRes.json()).data.access;

      // Create a draft interview session so we test opening an existing session and checking audio before starting
      const createRes = await request.post(`${apiBase}/interviews/`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        data: {
          interview_type: "technical",
          persona: "technical_interviewer",
          target_role: "Backend Python Engineer",
          experience_level: "mid",
          duration_minutes: 10,
          difficulty: "medium",
          focus_topics: ["Django", "PostgreSQL"],
        },
      });
      expect(createRes.status()).toBe(201);
      const sessionId = (await createRes.json()).data.id;

      await page.goto("/login");
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      // Open existing interview room
      await page.goto(`/interviews/${sessionId}`);
      await expect(page.getByText("Interview Preparation Summary")).toBeVisible({ timeout: 20000 });

      // Verify WebSocket live voice connection & check Mic + Speakers before starting
      await expect(page.getByText("Live Voice Connected")).toBeVisible({ timeout: 20000 });
      await page.getByRole("button", { name: /Check Mic & Speakers/i }).click();
      await expect(page.getByText(/Mic:/i)).not.toContainText("Not Checked", { timeout: 10000 });
      await expect(page.getByText("Speaker: Ready")).toBeVisible();

      // Start interview via WebSocket -> hear AI TTS + progressive transcript
      await page.getByRole("button", { name: "Start Interview" }).click();

      // Verify Turn 1 AI question + voice metadata + clean transcript
      await expect(page.getByText(/Question 1 of \d+/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByText(/Voice: /i)).toBeVisible({ timeout: 30000 });

      // Test Repeat Question button
      await page.getByRole("button", { name: /Repeat Question/i }).click();

      // Start microphone capture -> Chromium streams real spoken WAV into Vosk over WebSocket
      const startMicBtn = page.getByRole("button", { name: /Start Speaking/i });
      if (await startMicBtn.isVisible()) {
        await startMicBtn.click();
      }
      await expect(page.getByRole("button", { name: /Mute Mic/i })).toBeVisible({ timeout: 10000 });

      // Wait for real Vosk STT to populate recognized English words into the candidate transcript
      await expect(page.getByLabel("Your interview answer")).toHaveValue(
        /(django|python|transactions|project|backend)/i,
        { timeout: 30000 }
      );

      // Submit via Finish Answer
      await page.getByRole("button", { name: /Finish Answer/i }).click();

      // Wait for Phase 3 Qwen3:4B response & Turn 2 question + voice synthesis
      await expect(page.getByText(/Question 2 of \d+/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByText(/Synchronized Voice Transcript Segments/i)).toBeVisible();

      // Pause & Resume via WebSocket
      await page.getByRole("button", { name: /^Pause$/i }).click();
      await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible({ timeout: 10000 });
      await page.getByRole("button", { name: /^Resume$/i }).click();
      await expect(page.getByText("Active", { exact: true }).first()).toBeVisible({ timeout: 10000 });

      // End interview -> Completed summary
      await page.getByRole("button", { name: "End Interview" }).click();
      await page.getByRole("button", { name: "Confirm End Interview" }).click();
      await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 90000 });

      const finalBody = await page.locator("main").innerText();
      expect(finalBody.toLowerCase()).not.toContain("<think>");
      expect(pageErrors).toEqual([]);
      expect(serverErrors).toEqual([]);
    } finally {
      await browser.close();
      fs.rmSync(wavPath, { force: true });
    }
  });
});
