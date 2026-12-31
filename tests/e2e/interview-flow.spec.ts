import { expect, test } from "@playwright/test";

function buildSyntheticResumePdf(): Buffer {
  const lines = [
    "Maya Lin",
    "maya.lin@example.com | +1 555-221-8899 | Seattle, WA",
    "Education",
    "B.S. in Computer Science | Evergreen State University | 2019 - 2023 | GPA: 3.85/4.0",
    "Skills",
    "Languages: Python, TypeScript, SQL",
    "Frameworks: Django, FastAPI, Next.js",
    "Databases: PostgreSQL, Redis",
    "Tools: Docker, Git, Pytest",
    "Experience",
    "Backend Engineer | Cascade Cloud | Jul 2023 - Present",
    "- Built REST APIs with Django REST Framework and PostgreSQL",
    "- Optimized database queries and added composite indexes reducing p95 latency by 30%",
    "Projects",
    "LedgerFlow | Python, Django, PostgreSQL",
    "- Implemented atomic payment ledger transitions and idempotency keys",
  ];

  const escaped = lines
    .map((line, index) => {
      const safe = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      const dy = index === 0 ? 740 : -18;
      const dx = index === 0 ? 50 : 0;
      return `${dx} ${dy} Td (${safe}) Tj`;
    })
    .join("\n");

  const streamContent = `BT\n/F1 11 Tf\n${escaped}\nET\n`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, "utf8")} >>\nstream\n${streamContent}endstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

test.describe("InterviewX AI Phase 3 Live Dynamic AI Interview Flow", () => {
  test("login, upload & select resume, configure Technical interview, complete multi-turn live qwen3:4b interview, pause/resume, end, verify persistence & isolation", async ({
    page,
    request,
  }) => {
    test.setTimeout(240000);

    const pageErrors: Error[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const ownerEmail = `interview.owner.${uniqueSuffix}@example.com`;
    const otherEmail = `interview.other.${uniqueSuffix}@example.com`;
    const password = "StrongPassword123!";
    const apiBase = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:8000/api/v1";

    // Register User A and User B
    expect(
      (
        await request.post(`${apiBase}/auth/register/`, {
          data: {
            full_name: "Maya Lin",
            email: ownerEmail,
            password,
            confirm_password: password,
          },
        })
      ).status()
    ).toBe(201);

    expect(
      (
        await request.post(`${apiBase}/auth/register/`, {
          data: {
            full_name: "Other Candidate",
            email: otherEmail,
            password,
            confirm_password: password,
          },
        })
      ).status()
    ).toBe(201);

    // 1. Login
    await page.goto("/login");
    await page.getByLabel("Email address").fill(ownerEmail);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // 2. Upload synthetic PDF resume via API for speed/cleanliness, then select in UI
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Resumes", exact: true }).click();
    await expect(page).toHaveURL(/\/resumes/);
    await page.locator("#resume-file-input").setInputFiles({
      name: "maya_lin_resume.pdf",
      mimeType: "application/pdf",
      buffer: buildSyntheticResumePdf(),
    });
    await page.getByRole("button", { name: "Upload & Extract Resume" }).click();
    await expect(page.getByRole("link", { name: "maya_lin_resume.pdf" })).toBeVisible({
      timeout: 60000,
    });
    await expect(page.getByText("Extracted", { exact: true }).first()).toBeVisible({
      timeout: 90000,
    });

    // 3. Configure Technical interview with Technical Interviewer persona
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Interviews", exact: true }).click();
    await expect(page).toHaveURL(/\/interviews/);
    await page.getByRole("link", { name: "New Interview" }).click();
    await expect(page).toHaveURL(/\/interviews\/new/);

    await expect(page.getByText("maya_lin_resume.pdf").first()).toBeVisible();
    await page.getByRole("button", { name: /maya_lin_resume\.pdf/i }).click();
    await page.getByRole("button", { name: /^Technical Concepts,/i }).click();
    await page.getByRole("button", { name: /Technical Interviewer/i }).click();
    await page.getByLabel("Target Job Role").fill("Backend Engineer");
    await page.getByLabel("Duration").selectOption("10");
    await page.getByLabel("Initial Difficulty").selectOption("medium");
    await page.getByLabel(/Focus Skills or Topics/i).fill("Django, PostgreSQL");

    // 4. Start Interview -> live qwen3:4b opening question
    await page.getByRole("button", { name: "Start Interview" }).click();
    await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+/, { timeout: 60000 });
    const sessionId = page.url().split("/interviews/")[1];

    await expect(page.getByText("Question 1 of 4")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("active-ai-question")).toBeVisible({ timeout: 60000 });
    await expect(page.getByText("Current Question")).toBeVisible();

    // Ensure active studio hides navbar, Conversation History, scores, and <think> tags
    await expect(page.getByTestId("active-interview-studio")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
    await expect(page.getByText("Conversation History")).toHaveCount(0);
    const activeBody = await page.locator("main").innerText();
    expect(activeBody.toLowerCase()).not.toContain("<think>");
    expect(activeBody).not.toContain("Completed Interview Summary");

    // In headless mode without fake audio stream, attempting mic access triggers recovery input fallback cleanly
    await page.getByRole("button", { name: /Unmute Mic/i }).click();

    // 5. Submit multi-sentence answer via recovery fallback -> live qwen3:4b response & question 2
    const answerInput = page.getByLabel(/Recovery interview answer/i);
    await answerInput.fill(
      "In LedgerFlow, I used Django atomic transactions with select_for_update to prevent race conditions on balance updates. I also enforced unique idempotency keys in PostgreSQL so duplicate retries never double-charged a ledger entry."
    );
    await page.getByRole("button", { name: /Submit Recovery Answer/i }).click();

    await expect(page.getByText("Question 2 of 4")).toBeVisible({ timeout: 90000 });
    // Conversation History remains hidden while active!
    await expect(page.getByText("Conversation History")).toHaveCount(0);

    // 6. Pause and Resume
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Resume" }).click();

    // 7. Submit second multi-sentence answer -> question 3
    await page
      .getByLabel(/Recovery interview answer/i)
      .fill(
        "To reduce p95 latency by 30% at Cascade Cloud, I inspected slow query plans with EXPLAIN ANALYZE and added composite B-tree indexes aligned with our filter and sort columns."
      );
    await page.getByRole("button", { name: /Submit Recovery Answer/i }).click();
    await expect(page.getByText("Question 3 of 4")).toBeVisible({ timeout: 90000 });

    // 8. End Interview -> Redirects to /results and completes real Phase 5 Evaluation across reload
    await page.getByRole("button", { name: "End Interview" }).click();
    await page.getByRole("button", { name: "Confirm End Interview" }).click();
    await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+\/results$/, { timeout: 90000 });
    await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 120000 });
    await expect(page.getByTestId("overall-performance-cards")).toBeVisible();
    await expect(page.getByTestId("category-performance-chart")).toBeVisible();
    await expect(page.getByTestId("question-evaluation-accordion")).toBeVisible();
    await expect(page.getByTestId("improvement-plan-panel")).toBeVisible();
    await expect(page.getByText("Conversation History")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();

    await page.reload();
    await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId("overall-performance-cards")).toBeVisible();
    await expect(page.getByText("Conversation History")).toBeVisible();
    const completedText = await page.locator("main").innerText();
    expect(completedText.toLowerCase()).not.toContain("<think>");

    // Verify Interview History page displays Historical Performance & Trends
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Interviews", exact: true }).click();
    await expect(page.getByTestId("performance-history-panel")).toBeVisible({ timeout: 20000 });

    // 9. Verify another user cannot access this session or its Phase 5 evaluation report
    const loginB = await request.post(`${apiBase}/auth/login/`, {
      data: { email: otherEmail, password },
    });
    expect(loginB.status()).toBe(200);
    const tokenB = (await loginB.json()).data.access;
    const crossUserGet = await request.get(`${apiBase}/interviews/${sessionId}/`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossUserGet.status()).toBe(404);
    const crossUserEval = await request.get(`${apiBase}/interviews/${sessionId}/evaluation/`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossUserEval.status()).toBe(404);

    // Clean up uploaded resume via Resumes page
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Resumes", exact: true }).click();
    await page.getByRole("button", { name: /Delete maya_lin_resume\.pdf/i }).click();
    await page.getByRole("button", { name: "Confirm Delete" }).click();
    await expect(page.getByText(/maya_lin_resume\.pdf/i)).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
