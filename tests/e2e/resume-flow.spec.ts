import { expect, test } from "@playwright/test";

function buildSyntheticPdfBuffer(): Buffer {
  const lines = [
    "Alex Rivera",
    "alex.rivera@example.com | +1 555-777-8888 | Austin, TX",
    "Education",
    "B.S. Computer Science | Metro Tech University | 2020 - 2024 | GPA: 3.8/4.0",
    "Skills",
    "Languages: Python, TypeScript, SQL",
    "Frameworks: Django, Next.js, React",
    "Databases: PostgreSQL",
    "Tools: Docker, Git",
    "Experience",
    "Software Engineer Intern | Acme Cloud | Summer 2023",
    "- Built REST endpoints in Django and PostgreSQL",
    "Projects",
    "Resume Parser | Python, Django",
    "- Implemented deterministic resume extraction",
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

test.describe("InterviewX AI Phase 2 End-to-End Resume Intelligence Flow", () => {
  test("upload synthetic PDF, inspect extraction & AI status, edit extracted profile, verify ownership, and delete", async ({
    page,
    request,
  }) => {
    test.setTimeout(90000);
    const pageErrors: Error[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const ownerEmail = `resume.owner.${uniqueSuffix}@example.com`;
    const otherEmail = `resume.other.${uniqueSuffix}@example.com`;
    const password = "StrongPassword123!";

    // Register User A via API and log in through UI
    const apiBase = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:8000/api/v1";
    const regA = await request.post(`${apiBase}/auth/register/`, {
      data: {
        full_name: "Resume Owner",
        email: ownerEmail,
        password,
        confirm_password: password,
      },
    });
    expect(regA.status()).toBe(201);

    const regB = await request.post(`${apiBase}/auth/register/`, {
      data: {
        full_name: "Other Candidate",
        email: otherEmail,
        password,
        confirm_password: password,
      },
    });
    expect(regB.status()).toBe(201);

    await page.goto("/login");
    await page.getByLabel("Email address").fill(ownerEmail);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Open Resume Management
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Resumes", exact: true }).click();
    await expect(page).toHaveURL(/\/resumes/);

    // Upload synthetic PDF
    const pdfBuffer = buildSyntheticPdfBuffer();
    await page.locator("#resume-file-input").setInputFiles({
      name: "synthetic_alex_resume.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuffer,
    });
    await page.getByRole("button", { name: "Upload & Extract Resume" }).click();

    await expect(page.getByText("Processing resume...")).toBeHidden({
      timeout: 90000,
    });
    await expect(page.getByRole("link", { name: "synthetic_alex_resume.pdf" })).toBeVisible({
      timeout: 60000,
    });
    await expect(page.getByText("Extracted", { exact: true }).first()).toBeVisible({
      timeout: 90000,
    });

    // Open resume details
    await page.getByRole("link", { name: "synthetic_alex_resume.pdf" }).click();
    await expect(page).toHaveURL(/\/resumes\/[0-9a-f-]+/, { timeout: 20000 });
    const detailUrl = page.url();
    const resumeId = detailUrl.split("/resumes/")[1];

    // Verify extracted personal info and skills rendered
    await expect(page.getByText("Alex Rivera")).toBeVisible();
    await expect(page.getByText("Python", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Django", { exact: true }).first()).toBeVisible();

    // Edit extracted profile and verify persistence across reload
    await page.getByRole("button", { name: "Edit Extracted Profile" }).click();
    await page.getByLabel("Location").fill("Denver, CO");
    await page.getByRole("button", { name: "Save Extracted Profile" }).click();
    await expect(page.getByText("Extracted profile changes saved to PostgreSQL.")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Denver, CO")).toBeVisible({ timeout: 20000 });

    // Verify AI Analysis tab and Source Text tab
    await page.getByRole("tab", { name: "AI Analysis" }).click();
    await expect(page.getByRole("heading", { name: "AI Resume Analysis" })).toBeVisible();
    await expect(page.getByText("AI Analysis Ready").first()).toBeVisible();
    await expect(page.getByText("qwen3:4b").first()).toBeVisible();
    const analysisText = await page.locator("main").innerText();
    expect(analysisText.toLowerCase()).not.toContain("<think>");

    await page.getByRole("tab", { name: "Extracted Source Text" }).click();
    await expect(page.getByText(/Metro Tech University/)).toBeVisible();

    // Verify User B cannot access User A's resume via API
    const loginB = await request.post(`${apiBase}/auth/login/`, {
      data: { email: otherEmail, password },
    });
    expect(loginB.status()).toBe(200);
    const tokenB = (await loginB.json()).data.access;
    const unauthAccess = await request.get(`${apiBase}/resumes/${resumeId}/`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(unauthAccess.status()).toBe(404);

    // Delete resume and verify removal
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Confirm Delete" }).click();
    await expect(page).toHaveURL(/\/resumes$/);
    await expect(page.getByRole("link", { name: "synthetic_alex_resume.pdf" })).not.toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
