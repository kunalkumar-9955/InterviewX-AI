import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium, expect, test } from "@playwright/test";

test.describe("InterviewX AI Phase 7 Proctoring, Consent, Sensors, Appeals & Admin Review E2E", () => {
  test("full proctored workflow: consent -> preflight -> fullscreen -> browser/camera monitoring -> completion -> appeal -> admin review -> cross-user denial", async ({
    request,
    baseURL,
  }) => {
    test.setTimeout(300000);

    const browser = await chromium.launch({
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    });

    try {
      const context = await browser.newContext({
        baseURL: baseURL || "http://127.0.0.1:3000",
        permissions: ["camera", "microphone"],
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
      const emailCand = `proctor.e2e.a.${suffix}@example.com`;
      const emailOther = `proctor.e2e.b.${suffix}@example.com`;
      const emailAdmin = `proctor.e2e.admin.${suffix}@example.com`;
      const password = "StrongPassword123!";
      const apiBase = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:8000/api/v1";

      for (const [fullName, email] of [
        ["Proctor Candidate A", emailCand],
        ["Proctor Other B", emailOther],
        ["Proctor Admin Reviewer", emailAdmin],
      ]) {
        const reg = await request.post(`${apiBase}/auth/register/`, {
          data: { full_name: fullName, email, password, confirm_password: password },
        });
        expect(reg.status()).toBe(201);
      }

      // Promote dedicated test admin user safely in local test DB without exposing any register privilege escalation
      const backendDir = path.resolve(process.cwd(), "..", "backend");
      const pyExe = path.join(backendDir, ".venv", "Scripts", "python.exe");
      execFileSync(
        pyExe,
        [
          "manage.py",
          "shell",
          "-c",
          `from apps.users.models import User; u=User.objects.get(email='${emailAdmin}'); u.is_staff=True; u.save(update_fields=['is_staff'])`,
        ],
        { cwd: backendDir, stdio: "ignore" }
      );

      const loginA = await request.post(`${apiBase}/auth/login/`, {
        data: { email: emailCand, password },
      });
      expect(loginA.status()).toBe(200);
      const tokenA = (await loginA.json()).data.access;

      // Create an eligible TCS placement drive via API so test focuses on Round 1 proctoring flow
      const companiesRes = await request.get(`${apiBase}/placements/companies/?search=TCS`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      const tcsId = (await companiesRes.json()).data.companies[0].id;
      const tcsDetail = await request.get(`${apiBase}/placements/companies/${tcsId}/`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      const tcsRoles = (await tcsDetail.json()).data.roles;
      const swRole = tcsRoles.find((r: { slug: string }) => r.slug === "software-engineer") ?? tcsRoles[0];

      const driveRes = await request.post(`${apiBase}/placements/drives/`, {
        headers: { Authorization: `Bearer ${tokenA}` },
        data: {
          company_id: tcsId,
          role_id: swRole.id,
          schedule_mode: "accelerated_practice",
          candidate_eligibility_input: {
            degree: "B.Tech",
            branch: "CSE",
            graduation_year: 2026,
            cgpa: 8.5,
            active_backlogs: 0,
            skills: ["Python", "SQL", "OOP"],
          },
        },
      });
      expect(driveRes.status()).toBe(201);
      const driveData = (await driveRes.json()).data;
      const driveId = driveData.id;
      const round1Id = driveData.rounds[0].id;

      // 1-2. Login as Candidate A & navigate to Round 1
      await page.goto("/login");
      await page.getByLabel("Email address").fill(emailCand);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      await page.goto(`/placements/${driveId}/round/${round1Id}`);
      await expect(page.getByTestId("placement-proctoring-setup")).toBeVisible({ timeout: 20000 });

      // 3-4. Enable Proctoring -> Review & Accept Consent
      await page.getByRole("button", { name: /Enable Integrity Proctoring/i }).click();
      await expect(page.getByTestId("proctoring-consent-dialog")).toBeVisible({ timeout: 15000 });
      await expect(
        page.getByText(/Zero continuous video, audio recordings, or screenshots stored/i)
      ).toBeVisible();

      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: /Accept & Enable Monitoring/i }).click();
      await expect(page.getByTestId("proctoring-preflight-check")).toBeVisible({ timeout: 15000 });

      // 5. Complete Camera & Microphone Pre-flight Checks
      await page.getByRole("button", { name: /Verify Camera, Mic & Browser/i }).click();
      await expect(page.getByTestId("proctoring-preflight-check")).toContainText(/granted/i, {
        timeout: 20000,
      });

      // 6-7. Start Round -> Enter Fullscreen + Verify Monitoring Active & Camera Preview
      await page.getByRole("button", { name: /Begin Aptitude Assessment/i }).click();
      await expect(page.getByTestId("proctoring-monitoring-indicator")).toBeVisible({
        timeout: 20000,
      });
      await expect(page.getByTestId("proctoring-camera-preview")).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId("assessment-question-prompt")).toBeVisible({ timeout: 15000 });

      // Capture proctoring session ID cleanly via API
      const roundDetailRes = await request.get(`${apiBase}/placements/drives/${driveId}/rounds/${round1Id}/questions/`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      const psId = (await roundDetailRes.json()).data.round.proctoring_summary.id;
      expect(psId).toBeTruthy();

      // 8-9. Trigger controlled visibility change & verify event persistence + warning
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await expect(page.getByTestId("proctoring-warning-banner")).toBeVisible({ timeout: 15000 });

      // 10-11. Trigger fullscreen exit if active
      const fsActive = await page.evaluate(() => Boolean(document.fullscreenElement));
      if (fsActive) {
        await page.evaluate(() => document.exitFullscreen());
        await expect(page.getByText(/Not Fullscreen/i)).toBeVisible({ timeout: 10000 });
      }

      // 12-13. Complete Assessment (submit Round 1) & verify Monitoring Summary
      await page.getByRole("button", { name: "Finish & Submit" }).click();
      await page.getByRole("button", { name: "Confirm Submission" }).click();

      await expect(page.getByTestId("round-result-card")).toBeVisible({ timeout: 30000 });
      await expect(page.getByTestId("proctoring-integrity-report")).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId("proctoring-event-timeline")).toContainText(/tab hidden/i);

      // 14. Submit Appeal
      await page
        .getByLabel("Written Explanation")
        .fill("A browser notification stole focus briefly during question review.");
      await page.getByRole("button", { name: /Submit Appeal for Review/i }).click();
      await expect(page.getByText(/Submitted Appeals \(1\)/i)).toBeVisible({ timeout: 15000 });

      // Cross-check privacy & RBAC before admin resolution
      const loginB = await request.post(`${apiBase}/auth/login/`, {
        data: { email: emailOther, password },
      });
      const tokenB = (await loginB.json()).data.access;
      expect(
        (
          await request.get(`${apiBase}/proctoring/sessions/${psId}/summary/`, {
            headers: { Authorization: `Bearer ${tokenB}` },
          })
        ).status()
      ).toBe(404);
      expect(
        (
          await request.get(`${apiBase}/proctoring/admin/reviews/`, {
            headers: { Authorization: `Bearer ${tokenA}` },
          })
        ).status()
      ).toBe(403);

      // 15-17. Log out Candidate A -> Login as Admin -> Review Flagged Session & Accept Appeal
      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("menuitem", { name: "Logout" }).click();
      await expect(page).toHaveURL(/\/login/);

      await page.getByLabel("Email address").fill(emailAdmin);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("menuitem", { name: "Integrity Reviews", exact: true }).click();
      await expect(page).toHaveURL(/\/admin\/proctoring$/);
      await expect(page.getByTestId("admin-proctoring-review-panel")).toBeVisible({
        timeout: 15000,
      });

      await page.getByText("Proctor Candidate A").first().click();
      await expect(page.getByTestId("admin-review-detail-card")).toBeVisible({ timeout: 15000 });

      await page
        .getByLabel("Candidate-Visible Summary Note")
        .fill("Reviewed focus event; verified benign and cleared.");
      await page
        .getByLabel(/Private Admin Notes/i)
        .fill("SECRET ADMIN NOTE ONLY");
      await page.getByRole("button", { name: /Save Review Decision/i }).click();
      await expect(
        page.getByTestId("admin-review-detail-card").getByText("cleared", { exact: true }).first()
      ).toBeVisible({ timeout: 15000 });

      await page.getByRole("button", { name: /Accept Appeal/i }).click();
      await expect(page.getByText("accepted", { exact: true }).first()).toBeVisible({
        timeout: 15000,
      });

      // 18-19. Verify Candidate A sees cleared review status without private admin notes
      await page.getByRole("button", { name: "Account menu" }).click();
      await page.getByRole("menuitem", { name: "Logout" }).click();
      await expect(page).toHaveURL(/\/login/);
      await page.getByLabel("Email address").fill(emailCand);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      await page.goto(`/placements/${driveId}/round/${round1Id}`);
      await expect(page.getByTestId("proctoring-integrity-report")).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId("proctoring-review-status-badge")).toContainText(/cleared/i);
      const bodyText = await page.locator("main").innerText();
      expect(bodyText).not.toContain("SECRET ADMIN NOTE ONLY");

      expect(pageErrors).toEqual([]);
      expect(serverErrors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
});
