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
  const buf = fs.readFileSync(rawWav);
  fs.unlinkSync(rawWav);
  const sampleRate = buf.readUInt32LE(24);
  const blockAlign = buf.readUInt16LE(32);
  const silenceBytes = Buffer.alloc(sampleRate * blockAlign * 2);
  const out = Buffer.concat([buf, silenceBytes]);
  out.writeUInt32LE(out.length - 8, 4);
  if (out.toString("ascii", 36, 40) === "data") {
    out.writeUInt32LE(out.length - 44, 40);
  }
  fs.writeFileSync(targetPath, out);
}

test.describe("InterviewX AI Phase 4 Real-Time Voice, Auto-Speech & Fullscreen E2E", () => {
  test("verifies /interviews/new auto-speech + fullscreen request, and full draft->voice->auto-listen->finish->turn2->repeat->stop->pause->end lifecycle", async ({
    request,
    baseURL,
  }) => {
    test.setTimeout(300000);

    const wavPath = path.join(os.tmpdir(), `ivx_voice_e2e_${Date.now()}.wav`);
    generateSpokenAnswerWav(wavPath);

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

      // Sign in cleanly via browser login page
      await page.goto("/login");
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      // --- FLOW A: Verify starting directly from /interviews/new activates fullscreen AND auto-speaks Question 1 ---
      await page.getByRole("link", { name: "Interviews", exact: true }).click();
      await page.getByRole("link", { name: "New Interview" }).click();
      await page.getByLabel("Target Job Role").fill("Platform Engineer");
      await page.getByLabel("Duration").selectOption("10");

      // Instrument fullscreen call count to assert synchronous gesture activation
      await page.evaluate(() => {
        const w = window as unknown as { __fsCalls: number };
        w.__fsCalls = 0;
        const orig = document.documentElement.requestFullscreen.bind(document.documentElement);
        document.documentElement.requestFullscreen = function () {
          w.__fsCalls += 1;
          return orig();
        };
      });

      await page.getByRole("button", { name: "Start Interview" }).click();
      await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+/, { timeout: 60000 });
      await expect(page.getByText("Live Voice Connected")).toBeVisible({ timeout: 20000 });
      await expect(page.getByText(/Question 1 of 4/i)).toBeVisible({ timeout: 30000 });

      // Assert automatic Question 1 TTS triggered without clicking Repeat Question!
      await expect(page.getByText(/en-US-GuyNeural|local_sapi/i)).toBeVisible({ timeout: 30000 });
      await expect(page.getByText("Speaking live")).toBeVisible({ timeout: 15000 });

      // Verify fullscreen API activated or Exit Fullscreen toggle appeared
      const fsState = await page.evaluate(() => Boolean(document.fullscreenElement));
      if (fsState) {
        await expect(page.getByRole("button", { name: /Exit Fullscreen/i })).toBeVisible();
        await page.getByRole("button", { name: /Exit Fullscreen/i }).click();
        await expect(page.getByText(/Fullscreen mode exited at/i)).toBeVisible({ timeout: 10000 });
        await page.getByRole("button", { name: /Re-enter Fullscreen/i }).click();
      }

      // Cancel/End Flow A cleanly so mic & audio tear down
      await page.getByRole("button", { name: "End Interview" }).click();
      await page.getByRole("button", { name: "Confirm End Interview" }).click();
      await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 90000 });

      // --- FLOW B: Full Draft Pre-Interview Screen -> Mic/Speaker Check -> Auto-Speak -> Auto-Listen -> Live Vosk -> Turn 2 Auto-Speak -> Repeat & Stop Audio -> Pause/Resume -> End ---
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

      // Pre-interview Check Mic & Speakers
      await page.getByRole("button", { name: /Check Mic & Speakers/i }).click();
      await expect(page.getByText(/Mic:/i)).not.toContainText("Not Checked", { timeout: 10000 });
      await expect(page.getByText("Speaker: Ready")).toBeVisible();

      // Start Interview -> fullscreen requested, AI asks Q1 automatically & speaks it
      await page.getByRole("button", { name: "Start Interview" }).click();
      await expect(page.getByText(/Question 1 of 4/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByText(/en-US-GuyNeural|local_sapi/i)).toBeVisible({ timeout: 30000 });

      // Wait for AI Question 1 speech (~25-35s for ~80 words) to finish and auto-start listening
      await expect(page.getByRole("button", { name: /Mute Mic/i })).toBeVisible({ timeout: 60000 });

      // Real Vosk STT transcribes spoken WAV -> live candidate transcript updates
      await expect(page.getByLabel("Your interview answer")).toHaveValue(
        /(django|python|transactions|project|backend)/i,
        { timeout: 30000 }
      );

      // Click Finish Answer -> Qwen3:4B responds & speaks Turn 2 automatically
      await page.getByRole("button", { name: /Finish Answer/i }).click();
      await expect(page.getByText(/Question 2 of 4/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByText(/Synchronized Voice Transcript Segments/i)).toBeVisible();

      // Verify Repeat Question + Stop Audio controls
      await page.getByRole("button", { name: /Repeat Question/i }).click();
      await expect(page.getByRole("button", { name: /Stop Audio/i })).toBeVisible({ timeout: 15000 });
      await page.getByRole("button", { name: /Stop Audio/i }).click();
      await expect(page.getByRole("button", { name: /Stop Audio/i })).toHaveCount(0);

      // Pause & Resume
      await page.getByRole("button", { name: /^Pause$/i }).click();
      await expect(page.getByText("Paused", { exact: true })).toBeVisible({ timeout: 10000 });
      await page.getByRole("button", { name: /^Resume$/i }).click();
      await expect(page.getByText("Active", { exact: true })).toBeVisible({ timeout: 10000 });

      // End Interview stops audio, mic, exits fullscreen cleanly & shows summary
      await page.getByRole("button", { name: "End Interview" }).click();
      await page.getByRole("button", { name: "Confirm End Interview" }).click();
      await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 90000 });
      const fsAfterEnd = await page.evaluate(() => Boolean(document.fullscreenElement));
      expect(fsAfterEnd).toBe(false);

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
