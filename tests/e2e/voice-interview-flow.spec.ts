import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { chromium, expect, test } from "@playwright/test";

function generateSpokenAnswerWav(targetPath: string, text: string): void {
  const rawWav = path.join(os.tmpdir(), `ivx_raw_${Date.now()}.wav`).replace(/'/g, "''");
  const safeText = text.replace(/'/g, "''");
  const script = `
    Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try { $s.SelectVoice('Microsoft David Desktop') } catch {}
    $s.Rate = 0
    $s.SetOutputToWaveFile('${rawWav}')
    $s.Speak('${safeText}')
    $s.Dispose()
  `;
  execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Sta", "-Command", script], {
    stdio: "ignore",
  });
  const buf = fs.readFileSync(rawWav);
  fs.unlinkSync(rawWav);
  const sampleRate = buf.readUInt32LE(24);
  const blockAlign = buf.readUInt16LE(32);
  // 4.0s trailing silence inside the actual 'data' chunk so 2.0s VAD end-of-speech triggers before Chromium loops
  const silenceBytes = Buffer.alloc(Math.round(sampleRate * blockAlign * 4.0));
  const out = Buffer.concat([buf, silenceBytes]);
  out.writeUInt32LE(out.length - 8, 4);
  const dataMarkerIdx = out.indexOf(Buffer.from("data"), 12);
  if (dataMarkerIdx !== -1 && dataMarkerIdx + 8 <= out.length) {
    const existingDataSize = out.readUInt32LE(dataMarkerIdx + 4);
    out.writeUInt32LE(existingDataSize + silenceBytes.length, dataMarkerIdx + 4);
  }
  fs.writeFileSync(targetPath, out);
}

test.describe("InterviewX AI Phase 4 Autonomous Voice, Auto-Submit & Fullscreen Lifecycle E2E", () => {
  test("verifies /interviews/new auto-speech + synchronous fullscreen (no Exit Fullscreen), and hands-free Q1->speech->VAD silence->auto-submit->Q2->auto-listen->end->auto-exit fullscreen", async ({
    request,
    baseURL,
  }) => {
    test.setTimeout(360000);

    const wavPath = path.join(os.tmpdir(), `ivx_voice_e2e_${Date.now()}.wav`);
    generateSpokenAnswerWav(
      wavPath,
      "In my backend project I worked with Python, Django REST Framework and PostgreSQL."
    );

    const browser = await chromium.launch({
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-audio-capture=${wavPath}`,
        "--autoplay-policy=no-user-gesture-required",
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

      await page.goto("/login");
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      // --- FLOW A: /interviews/new -> synchronous fullscreen + NO manual Exit Fullscreen + auto-speech ---
      await page.getByRole("link", { name: "Interviews", exact: true }).click();
      await page.getByRole("link", { name: "New Interview" }).click();
      await page.getByLabel("Target Job Role").fill("Platform Engineer");
      await page.getByLabel("Duration").selectOption("10");

      await page.getByRole("button", { name: "Start Interview" }).click();
      await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+/, { timeout: 60000 });
      await expect(page.getByText("Live Voice Connected")).toBeVisible({ timeout: 20000 });
      await expect(page.getByText(/Question 1 of 4/i)).toBeVisible({ timeout: 30000 });
      await expect(page.getByText(/en-US-GuyNeural|local_sapi/i)).toBeVisible({ timeout: 30000 });

      // Must NOT render Finish Answer, Submit Answer, or manual Exit Fullscreen button
      await expect(page.getByRole("button", { name: /Finish Answer/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Submit Answer$/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Exit Fullscreen/i })).toHaveCount(0);

      // If fullscreen activated in Chromium, unexpected programmatic exit shows logged warning + Re-enter Fullscreen
      const fsActiveA = await page.evaluate(() => Boolean(document.fullscreenElement));
      if (fsActiveA) {
        await page.evaluate(() => document.exitFullscreen());
        await expect(page.getByText(/Fullscreen mode exited at/i)).toBeVisible({ timeout: 10000 });
        await page.getByRole("button", { name: /Re-enter Fullscreen/i }).click();
      }

      await page.getByRole("button", { name: "End Interview" }).click();
      await page.getByRole("button", { name: "Confirm End Interview" }).click();
      await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 90000 });
      expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);

      // --- FLOW B: Hands-free autonomous conversation loop ---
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

      await page.goto(`/interviews/${sessionId}`);
      await expect(page.getByText("Interview Preparation Summary")).toBeVisible({ timeout: 20000 });
      await expect(page.getByText("Live Voice Connected")).toBeVisible({ timeout: 20000 });

      await page.getByRole("button", { name: /Check Mic & Speakers/i }).click();
      await expect(page.getByText(/Mic:/i)).not.toContainText("Not Checked", { timeout: 10000 });
      await expect(page.getByText("Speaker: Ready")).toBeVisible();

      // Start Interview -> fullscreen activated, Q1 spoken automatically
      await page.getByRole("button", { name: "Start Interview" }).click();
      await expect(page.getByText(/Question 1 of 4/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByText(/en-US-GuyNeural|local_sapi/i)).toBeVisible({ timeout: 30000 });
      await expect(page.getByRole("button", { name: /Finish Answer/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Submit Answer$/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Exit Fullscreen/i })).toHaveCount(0);

      // Wait for Q1 TTS to finish and auto-start microphone listening
      await expect(page.getByRole("button", { name: /Mute Mic/i })).toBeVisible({ timeout: 60000 });

      // Candidate speaks -> live transcript appears progressively without duplicated prefixes
      const liveTranscript = page.getByTestId("live-candidate-transcript");
      await expect(liveTranscript).toContainText(/(python|django|postgresql|project|backend)/i, {
        timeout: 30000,
      });

      // Trailing silence (3.5s) > 2.0s VAD threshold -> auto-finalizes -> auto-submits -> AI generates & speaks Question 2!
      await expect(page.getByText(/Question 2 of 4/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByText(/Synchronized Voice Transcript Segments/i)).toBeVisible();

      // Wait for Question 2 AI voice to finish and auto-open microphone again!
      await expect(page.getByRole("button", { name: /Mute Mic/i })).toBeVisible({ timeout: 60000 });

      // Repeat Question + Stop Audio controls
      await page.getByRole("button", { name: /Repeat Question/i }).click();
      await expect(page.getByRole("button", { name: /Stop Audio/i })).toBeVisible({ timeout: 15000 });
      await page.getByRole("button", { name: /Stop Audio/i }).click();
      await expect(page.getByRole("button", { name: /Stop Audio/i })).toHaveCount(0);

      // Pause & Resume
      await page.getByRole("button", { name: /^Pause$/i }).click();
      await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible({
        timeout: 10000,
      });
      await page.getByRole("button", { name: /^Resume$/i }).click();
      await expect(page.getByText("Active", { exact: true })).toBeVisible({ timeout: 10000 });

      // End Interview -> mic, audio, WebSocket tear down & fullscreen automatically exits
      await page.getByRole("button", { name: "End Interview" }).click();
      await page.getByRole("button", { name: "Confirm End Interview" }).click();
      await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 90000 });
      expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);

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
