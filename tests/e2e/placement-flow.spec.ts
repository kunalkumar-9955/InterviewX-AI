import { expect, test } from "@playwright/test";

// Controlled mapping of original authored bank answers by question substring for deterministic E2E scoring
const KNOWN_ANSWERS: Array<{ match: string; answer: Record<string, unknown> }> = [
  { match: "percentage reduction in latency", answer: { key: "B" } },
  { match: "Worker Node A processes", answer: { key: "A" } },
  { match: "3-character access codes", answer: { value: 24 } },
  { match: "average response time of 4 microservices", answer: { key: "C" } },
  { match: "3, 9, 21, 45, 93", answer: { key: "B" } },
  { match: "All indexed queries avoid full table scans", answer: { key: "B" } },
  { match: "Tasks P, Q, R, S execute sequentially", answer: { key: "A" } },
  { match: "cache expired early", answer: { key: "A" } },
  { match: "Idempotent endpoints guarantee", answer: { key: "B" } },
  { match: "binary search on a sorted array", answer: { key: "B" } },
  { match: "Binary Search Tree visits nodes", answer: { key: "B" } },
  { match: "Python snippet below", answer: { key: "B" } },
  { match: "reverse ManyToMany or reverse ForeignKey", answer: { key: "B" } },
  {
    match: "Write a standard SQL SELECT query",
    answer: {
      text: "SELECT user_id, COUNT(*) FROM orders GROUP BY user_id HAVING COUNT(*) > 3;",
    },
  },
  { match: "ACID property guarantees", answer: { key: "D" } },
  { match: "Dependency Inversion (DIP)", answer: { keys: ["A", "B", "D"] } },
  { match: "equals() and hashCode()", answer: { key: "A" } },
  { match: "standard JavaScript runtime", answer: { key: "C" } },
  { match: "stable `key` props", answer: { key: "A" } },
  { match: "Coffman's four conditions", answer: { key: "B" } },
  { match: "authenticated user is not permitted", answer: { key: "B" } },
  { match: "readiness probes differ from liveness probes", answer: { key: "A" } },
  { match: "imbalanced fraud dataset", answer: { key: "A" } },
  {
    match: "RAG or document-analysis pipeline",
    answer: {
      text: "Untrusted input can embed prompt injection to override instructions, so delimiter isolation and schema validation prevent hallucination and unsafe outputs.",
    },
  },
  { match: "stale-read alerts triggered", answer: { key: "B" } },
  { match: "Two campus shuttles leave terminals", answer: { key: "B" } },
  { match: "marked up by 25% above baseline", answer: { key: "B" } },
  { match: "picks 2 servers at random without replacement", answer: { key: "A" } },
  { match: "Is integer N divisible by 6", answer: { key: "C" } },
  { match: "Five microservices A, B, C, D, E", answer: { key: "C" } },
  { match: "Q1 API calls = 400k", answer: { key: "C" } },
  { match: "Region North handles 60%", answer: { key: "B" } },
  { match: "'STACK' is shifted +1", answer: { key: "A" } },
  { match: "static int x = 2", answer: { key: "C" } },
  { match: "this C function print across three calls", answer: { key: "C" } },
  { match: "arr[2]` and `*(ptr + 1)", answer: { key: "B" } },
  { match: "calling `trace(3)`", answer: { key: "A" } },
  { match: "bitwise expression below", answer: { key: "B" } },
  { match: "must hold simultaneously for a resource deadlock", answer: { key: "A" } },
  { match: "relational databases favor B+ Trees", answer: { key: "A" } },
  {
    match: "whether a singly linked list has a cycle",
    answer: {
      text: "Check head == null or head.next == null -> return null. Move slow by 1 and fast by 2 until slow == fast, reset slow to head, and move both by 1 to find cycle entry.",
    },
  },
  {
    match: "Lowest Common Ancestor (LCA)",
    answer: {
      text: "If root is null or root equals p or q return root. Recurse on root.left and root.right; if both return non-null then root is the LCA.",
    },
  },
  {
    match: "refresh tokens in HttpOnly cookies",
    answer: {
      text: "HttpOnly cookies block JavaScript access under XSS, while rotation and blacklist checks revoke reused tokens.",
    },
  },
];

async function answerCurrentAssessmentQuestion(page: import("@playwright/test").Page) {
  const promptText = await page.getByTestId("assessment-question-prompt").innerText();
  const matched = KNOWN_ANSWERS.find((entry) => promptText.includes(entry.match));
  if (!matched) {
    // fallback if a generated or unexpected item appears
    const radio = page.getByRole("radio").first();
    if ((await radio.count()) > 0) {
      await radio.click();
      return;
    }
    return;
  }

  const ans = matched.answer;
  if (typeof ans.key === "string") {
    await page.getByRole("radio", { name: new RegExp(`^${ans.key}\\b`) }).click();
  } else if (Array.isArray(ans.keys)) {
    for (const k of ans.keys) {
      await page.getByRole("checkbox", { name: new RegExp(`^${k}\\b`) }).click();
    }
  } else if (ans.value !== undefined) {
    const input = page.getByLabel("Numerical Answer");
    await input.fill(String(ans.value));
    await input.blur();
  } else if (typeof ans.text === "string") {
    const area = page.getByRole("textbox").first();
    await area.fill(ans.text);
    await area.blur();
  }
}

test.describe("InterviewX AI Phase 6 Company Placement Simulator E2E", () => {
  test("browse companies, configure role & eligibility, preview rounds, complete aptitude & technical rounds, launch linked Phase 3-5 interview round, verify report, reload persistence, and cross-user isolation", async ({
    page,
    request,
  }) => {
    test.setTimeout(360000);

    const pageErrors: Error[] = [];
    const serverErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const emailA = `place.e2e.a.${suffix}@example.com`;
    const emailB = `place.e2e.b.${suffix}@example.com`;
    const password = "StrongPassword123!";
    const apiBase = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:8000/api/v1";

    for (const [name, em] of [
      ["Placement E2E Candidate", emailA],
      ["Other Candidate", emailB],
    ]) {
      const reg = await request.post(`${apiBase}/auth/register/`, {
        data: { full_name: name, email: em, password, confirm_password: password },
      });
      expect(reg.status()).toBe(201);
    }

    // 1. Login via UI
    await page.goto("/login");
    await page.getByLabel("Email address").fill(emailA);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // 2. Navigate to Placements catalogue -> verify Josh Technology Group variants & disclosure, then open TCS
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Placements", exact: true }).click();
    await expect(page).toHaveURL(/\/placements$/);
    await expect(page.getByRole("heading", { name: "Josh Technology Group" })).toBeVisible({ timeout: 20000 });
    await page.getByLabel("Search companies or roles").fill("Josh Technology Group");
    await expect(page.getByRole("heading", { name: "TCS" })).not.toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: /Explore Roles/i }).first().click();
    await expect(page).toHaveURL(/\/placements\/companies\/[0-9a-f-]+$/);
    await expect(page.getByText(/Independent practice simulation based on publicly reported candidate experiences/i)).toBeVisible();
    await expect(page.getByText(/SDE — Campus Hiring \(5-Stage Track\)/i)).toBeVisible();
    await expect(page.getByText(/SDE — Extended Pool \/ On-Campus Drive \(7-Stage Track\)/i)).toBeVisible();

    await page.getByRole("link", { name: "Back to Placement Catalogue" }).click();
    await expect(page).toHaveURL(/\/placements$/);
    await expect(page.getByRole("heading", { name: "TCS" })).toBeVisible({ timeout: 20000 });
    await page.getByLabel("Search companies or roles").fill("TCS");
    await expect(page.getByRole("heading", { name: "Accenture" })).not.toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: /Explore Roles/i }).first().click();
    await expect(page).toHaveURL(/\/placements\/companies\/[0-9a-f-]+$/);
    await expect(page.getByText(/Round Structure Preview/i)).toBeVisible();

    // 3. Configure Drive & Verify Eligibility
    await page.getByRole("link", { name: /Configure .* Drive/i }).click();
    await expect(page).toHaveURL(/\/placements\/create/);
    await page.getByRole("radio", { name: /Software Engineer/i }).click();

    await page.getByLabel("Degree").fill("B.Tech");
    await page.getByLabel("Branch").fill("CSE");
    await page.getByLabel("Graduation Year").fill("2026");
    await page.getByLabel("CGPA (out of 10)").fill("8.5");
    await page.getByLabel("Active Backlogs").fill("0");
    await page.getByLabel("Skills (comma-separated, optional)").fill("Python, SQL, OOP");
    await page.getByRole("button", { name: "Verify Eligibility" }).click();
    await expect(page.getByTestId("eligibility-preview")).toContainText(/eligible/i);

    await page.getByLabel("Schedule Mode").selectOption("accelerated_practice");
    await page.getByRole("button", { name: /Register & Preview All Rounds/i }).click();

    // 4. Preview All 5 Rounds -> Start Drive
    await expect(page).toHaveURL(/\/placements\/[0-9a-f-]+\/overview$/, { timeout: 20000 });
    const driveUrl = page.url();
    const driveId = driveUrl.split("/placements/")[1].split("/")[0];

    await expect(page.getByTestId("placement-round-timeline")).toBeVisible();
    await expect(page.getByText(/Round 1: Aptitude Assessment/i)).toBeVisible();
    await expect(page.getByText(/Round 2: Technical Assessment/i)).toBeVisible();
    await expect(page.getByText(/Round 3: Technical Interview/i)).toBeVisible();
    await expect(page.getByText(/Round 4: Managerial Interview/i)).toBeVisible();
    await expect(page.getByText(/Round 5: HR Interview/i)).toBeVisible();

    await page.getByRole("button", { name: "Start Drive" }).click();

    // 5. Complete Round 1 (Aptitude Assessment)
    await page.getByRole("button", { name: "Start Round" }).first().click();
    await expect(page).toHaveURL(/\/placements\/[0-9a-f-]+\/round\/[0-9a-f-]+$/);
    await expect(page.getByTestId("assessment-runner")).toBeVisible({ timeout: 20000 });

    const navCountR1 = await page.getByRole("navigation", { name: "Question navigator" }).getByRole("button").count();
    for (let i = 0; i < navCountR1; i++) {
      await page.getByRole("navigation", { name: "Question navigator" }).getByRole("button").nth(i).click();
      await answerCurrentAssessmentQuestion(page);
    }
    await page.getByRole("button", { name: /Finish & Submit/i }).click();
    await page.getByRole("button", { name: "Confirm Submission" }).click();

    await expect(page.getByTestId("round-result-card")).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("round-result-card").getByText("Qualified", { exact: true })).toBeVisible();

    // 6. Move to Round 2 (Technical Assessment) -> Qualify
    await page.getByRole("link", { name: /Back to Drive Overview/i }).click();
    await expect(page.getByTestId("placement-round-card-1").getByText("Qualified", { exact: true })).toBeVisible();
    await page.getByTestId("placement-round-card-2").getByRole("button", { name: "Start Round" }).click();
    await expect(page.getByTestId("assessment-runner")).toBeVisible({ timeout: 20000 });

    const navCountR2 = await page.getByRole("navigation", { name: "Question navigator" }).getByRole("button").count();
    for (let i = 0; i < navCountR2; i++) {
      await page.getByRole("navigation", { name: "Question navigator" }).getByRole("button").nth(i).click();
      await answerCurrentAssessmentQuestion(page);
    }
    await page.getByRole("button", { name: /Finish & Submit/i }).click();
    await page.getByRole("button", { name: "Confirm Submission" }).click();

    await expect(page.getByTestId("round-result-card")).toBeVisible({ timeout: 45000 });
    await expect(page.getByTestId("round-result-card")).toContainText("Qualified");

    // 7. Start Round 3 (Technical Interview) -> Launch real Phase 3-5 Interview Room
    await page.getByRole("link", { name: /Back to Drive Overview/i }).click();
    await page.getByTestId("placement-round-card-3").getByRole("button", { name: "Start Round" }).click();
    await expect(page.getByTestId("placement-interview-round-card")).toBeVisible({ timeout: 20000 });

    await page.getByRole("link", { name: /Open Interview Room/i }).click();
    await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+$/, { timeout: 20000 });
    await page.getByRole("button", { name: "Start Interview" }).click();
    await expect(page.getByTestId("active-interview-studio")).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId("active-ai-question")).toBeVisible({ timeout: 60000 });

    await page.getByRole("button", { name: /Unmute Mic/i }).click();
    await page
      .getByLabel(/Recovery interview answer/i)
      .fill(
        "In Python and Django REST Framework, I design normalized PostgreSQL schemas, use select_for_update for atomic transactions, optimize slow queries with composite indexes, and separate concerns cleanly into service modules."
      );
    await page.getByRole("button", { name: /Submit Recovery Answer/i }).click();
    await expect(page.getByText(/Question 2 of/i)).toBeVisible({ timeout: 90000 });

    await page.getByRole("button", { name: "End Interview" }).click();
    await page.getByRole("button", { name: "Confirm End Interview" }).click();
    await expect(page).toHaveURL(/\/interviews\/[0-9a-f-]+\/results$/, { timeout: 90000 });
    await expect(page.getByText("Completed Interview Summary")).toBeVisible({ timeout: 180000 });

    // 8. Return to Placement Drive -> View Results & Verify Reload Persistence
    await page.getByRole("link", { name: /Return to Placement Drive/i }).click();
    await expect(page.getByTestId("round-result-card")).toBeVisible({ timeout: 30000 });

    await page.getByRole("link", { name: /View Placement Report/i }).click();
    await expect(page).toHaveURL(new RegExp(`/placements/${driveId}/results$`), { timeout: 20000 });
    await expect(page.getByTestId("final-placement-report")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/not an official recruitment decision/i)).toBeVisible();

    await page.reload();
    await expect(page.getByTestId("final-placement-report")).toBeVisible({ timeout: 20000 });

    // 9. Open a live DSA Coding Round (Razorpay Round 1) -> test 5-language IDE & honest sandbox execution
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Placements", exact: true }).click();
    await expect(page).toHaveURL(/\/placements$/, { timeout: 20000 });
    await expect(page.getByRole("heading", { name: "Accenture" })).toBeVisible({ timeout: 15000 });
    await page.getByLabel("Search companies or roles").fill("Razorpay");
    await expect(page.getByRole("heading", { name: "Accenture" })).not.toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("heading", { name: "Razorpay" })).toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: /Explore Roles/i }).first().click();
    await expect(page.getByRole("heading", { name: /Razorpay Placement Simulation/i })).toBeVisible({ timeout: 15000 });
    await page.getByRole("link", { name: /Configure .* Drive/i }).click();
    await expect(page).toHaveURL(/\/placements\/create/, { timeout: 15000 });
    await page.getByRole("radio", { name: /Backend SDE/i }).click();
    await page.getByLabel("Schedule Mode").selectOption("accelerated_practice");
    await page.getByRole("button", { name: /Register & Preview All Rounds/i }).click();
    await expect(page).toHaveURL(/\/placements\/[0-9a-f-]+\/overview$/, { timeout: 20000 });
    await page.getByRole("button", { name: "Start Drive" }).click();
    await expect(page.getByTestId("placement-round-card-1").getByRole("button", { name: "Start Round" })).toBeVisible({ timeout: 15000 });
    await page.getByTestId("placement-round-card-1").getByRole("button", { name: "Start Round" }).click();
    await expect(page.getByTestId("coding-assessment")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Isolated Code Execution Runner Unavailable/i)).toBeVisible();
    await page.getByLabel(/Programming language/i).selectOption("cpp");
    await expect(page.getByLabel("Source code editor")).toContainText("#include");
    await page.getByRole("button", { name: "Run Sample Tests" }).click();
    await expect(page.getByTestId("coding-sample-run-output")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "Submit Solution" }).click();
    await expect(page.getByText(/Recorded Submissions \(1\)/i)).toBeVisible({ timeout: 15000 });

    // 10. History page & cross-user isolation (User B gets 404)
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Placements", exact: true }).click();
    await expect(page).toHaveURL(/\/placements$/, { timeout: 20000 });
    await page.getByRole("link", { name: "Drive History" }).click();
    await expect(page).toHaveURL(/\/placements\/history$/, { timeout: 20000 });
    await expect(page.getByTestId("placement-history-panel")).toBeVisible();
    await expect(page.getByText(/TCS — Software Engineer/i)).toBeVisible();

    const loginB = await request.post(`${apiBase}/auth/login/`, {
      data: { email: emailB, password },
    });
    const tokenB = (await loginB.json()).data.access;
    const crossDrive = await request.get(`${apiBase}/placements/drives/${driveId}/`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossDrive.status()).toBe(404);
    const crossResults = await request.get(`${apiBase}/placements/drives/${driveId}/results/`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossResults.status()).toBe(404);

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
