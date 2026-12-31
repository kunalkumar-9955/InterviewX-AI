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

test.describe("InterviewX AI Studio UX, Distraction-Free Mode & Autonomous Voice E2E", () => {
  test("verifies normal nav on Dashboard/Resumes/Profile, distraction-free studio during active interview (desktop+mobile), hands-free voice loop, and results redirect with Conversation History", async ({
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
        viewport: { width: 1280, height: 800 },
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

      // 1-3. Verify normal navigation IS visible on Dashboard, Resumes, Profile
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
      await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Resumes", exact: true }).click();
      await expect(page).toHaveURL(/\/resumes/);
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("menuitem", { name: "Profile", exact: true }).click();
      await expect(page).toHaveURL(/\/profile/);
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();

      // --- FLOW A: Start directly from /interviews/new -> Dedicated Studio Mode ---
      await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Interviews", exact: true }).click();
      await page.getByRole("link", { name: "New Interview" }).click();
      await page.getByLabel("Target Job Role").fill("Platform Engineer");
      await page.getByLabel("Duration").selectOption("10");

      await page.getByRole("button", { name: "Start Interview" }).click();
      await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+/, { timeout: 60000 });
      await expect(page.getByTestId("active-interview-studio")).toBeVisible({ timeout: 20000 });
      await expect(page.getByText("Connected", { exact: true })).toBeVisible({ timeout: 20000 });
      await expect(page.getByText(/Question 1 of 4/i)).toBeVisible({ timeout: 30000 });
      await expect(page.getByRole("button", { name: /^Pause$/i })).toBeVisible({ timeout: 60000 });

      // Must hide global nav, Conversation History, settings, Repeat Question, Finish/Submit/Exit Fullscreen
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
      await expect(page.getByText("Conversation History")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Finish Answer/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Submit Answer$/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Exit Fullscreen/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Repeat Question/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Check Mic & Speakers/i })).toHaveCount(0);

      // Unexpected fullscreen exit warning + re-enter
      const fsActiveA = await page.evaluate(() => Boolean(document.fullscreenElement));
      if (fsActiveA) {
        await page.evaluate(() => document.exitFullscreen());
        await expect(page.getByText(/Fullscreen mode exited at/i)).toBeVisible({ timeout: 10000 });
        await page.getByRole("button", { name: /Re-enter Fullscreen/i }).click();
      }

      // End Flow A (0 answered questions -> routes to /results with Needs Review / Conversation History)
      await page.getByRole("button", { name: "End Interview" }).click();
      await page.getByRole("button", { name: "Confirm End Interview" }).click();
      await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+\/results$/, { timeout: 90000 });
      await expect(page.getByText("Conversation History")).toBeVisible({ timeout: 30000 });
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
      expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);

      // --- FLOW B: Pre-Interview Readiness -> Active Studio -> Hands-Free Voice Loop -> Mobile Check -> Results ---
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
      await expect(page.getByText("Audio & Speech Readiness")).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();

      await page.getByRole("button", { name: /Check Mic & Speakers/i }).click();
      await expect(page.getByText(/Mic:/i)).not.toContainText("Not Checked", { timeout: 10000 });
      await expect(page.getByText("Speaker: Ready")).toBeVisible();

      await page.getByRole("button", { name: "Start Interview" }).click();
      await expect(page.getByTestId("active-interview-studio")).toBeVisible({ timeout: 30000 });
      await expect(page.getByText(/Question 1 of 4/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByRole("button", { name: /^Pause$/i })).toBeVisible({ timeout: 60000 });
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
      await expect(page.getByText("Conversation History")).toHaveCount(0);

      // Verify responsive mobile layout has zero horizontal overflow (temporarily leave fullscreen for Chromium bounds)
      const fsActiveB = await page.evaluate(() => Boolean(document.fullscreenElement));
      if (fsActiveB) {
        await page.evaluate(() => document.exitFullscreen());
        await expect(page.getByRole("button", { name: /Re-enter Fullscreen/i })).toBeVisible({
          timeout: 10000,
        });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(mobileOverflow).toBe(false);
      await expect(page.getByRole("button", { name: "End Interview" })).toBeVisible();
      await page.setViewportSize({ width: 1280, height: 800 });
      if (fsActiveB) {
        await page.getByRole("button", { name: /Re-enter Fullscreen/i }).click();
      }

      // Wait for Q1 speech to finish -> auto-listening active ("Mute Mic" button visible)
      await expect(page.getByRole("button", { name: /^Mute Mic$/i })).toBeVisible({ timeout: 60000 });

      // Live candidate transcript updates
      const liveTranscript = page.getByTestId("live-candidate-transcript");
      await expect(liveTranscript).toContainText(/(python|django|postgresql|project|backend)/i, {
        timeout: 30000,
      });

      // 2.0s VAD silence triggers automatic submission -> Question 2 appears and Conversation History stays hidden!
      await expect(page.getByText(/Question 2 of 4/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByText("Conversation History")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);

      // Wait for Question 2 AI speech -> auto-open mic again
      await expect(page.getByRole("button", { name: /Mute Mic/i })).toBeVisible({ timeout: 60000 });

      // Pause & Resume inside Studio
      await page.getByRole("button", { name: /^Pause$/i }).click();
      await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible({
        timeout: 10000,
      });
      await page.getByRole("button", { name: /^Resume$/i }).click();

      // End Interview -> auto-cleanup + exit fullscreen + navigate to /results showing Conversation History!
      await page.getByRole("button", { name: "End Interview" }).click();
      await page.getByRole("button", { name: "Confirm End Interview" }).click();
      await expect(page).toHaveURL(new RegExp(`/interviews/${sessionId}/results$`), {
        timeout: 90000,
      });
      await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 180000 });
      await expect(page.getByTestId("overall-performance-cards")).toBeVisible();
      await expect(page.getByText("Conversation History")).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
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
