import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.describe("InterviewX AI Phase 8 SaaS Billing, RBAC & Super Admin E2E", () => {
  test("candidate quotas/password/deletion + unauthorized guard + super_admin user/rbac/analytics/backup flow", async ({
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

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const candEmail = `saas.cand.${suffix}@example.com`;
    const superEmail = `saas.super.${suffix}@example.com`;
    const passInitial = "StrongPassword123!";
    const passUpdated = "UpdatedStrongPass456!";
    const apiBase = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:8000/api/v1";

    for (const [fullName, email] of [
      ["Phase8 E2E Candidate", candEmail],
      ["Phase8 E2E SuperAdmin", superEmail],
    ]) {
      const reg = await request.post(`${apiBase}/auth/register/`, {
        data: { full_name: fullName, email, password: passInitial, confirm_password: passInitial },
      });
      expect(reg.status()).toBe(201);
    }

    // Promote super_admin safely in local DB for admin E2E test only
    const backendDir = path.resolve(process.cwd(), "..", "backend");
    const pyExe = path.join(backendDir, ".venv", "Scripts", "python.exe");
    execFileSync(
      pyExe,
      [
        "manage.py",
        "shell",
        "-c",
        `from apps.users.models import User; u=User.objects.get(email='${superEmail}'); u.role='super_admin'; u.is_staff=True; u.is_superuser=True; u.save()`,
      ],
      { cwd: backendDir, stdio: "ignore" }
    );

    // 1. Candidate signs in via UI -> checks /billing & honest disabled payment state
    await page.goto("/login");
    await page.getByLabel("Email address", { exact: false }).fill(candEmail);
    await page.getByLabel("Password", { exact: true }).fill(passInitial);
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/billing");
    await expect(page.getByText(/Current Plan: Free Starter/i)).toBeVisible();
    await expect(page.getByText(/Payment Gateway Status: DISABLED \(Unconfigured\)/i)).toBeVisible();

    // Candidate creates 1 interview via API -> quota ledger updates cleanly on /billing
    const candLogin = await request.post(`${apiBase}/auth/login/`, {
      data: { email: candEmail, password: passInitial },
    });
    const candToken = (await candLogin.json()).data.access;
    const createInt = await request.post(`${apiBase}/interviews/`, {
      headers: { Authorization: `Bearer ${candToken}` },
      data: {
        interview_type: "technical",
        persona: "technical_interviewer",
        target_role: "Software Engineer",
        experience_level: "mid",
        duration_minutes: 15,
        difficulty: "medium",
      },
    });
    expect(createInt.status()).toBe(201);

    await page.reload();
    await expect(page.getByText("1 / 5")).toBeVisible();
    await expect(page.getByText(/interviews · commit/i).first()).toBeVisible();

    // Candidate updates password & submits deletion request on /profile
    await page.goto("/profile");
    await page.getByLabel("Current Password").fill(passInitial);
    await page.getByLabel("New Password", { exact: true }).fill(passUpdated);
    await page.getByLabel("Confirm New Password").fill(passUpdated);
    await page.getByRole("button", { name: /update password/i }).click();
    await expect(page.getByText(/Password updated/i)).toBeVisible();

    await page.getByLabel(/reason for deletion/i).fill("E2E verification deletion queue test");
    await page.getByRole("button", { name: /submit deletion request/i }).click();
    await expect(page.getByText("E2E verification deletion queue test")).toBeVisible();

    // Candidate visiting /admin directly is blocked
    await page.goto("/admin");
    await expect(page.getByText(/Administrator Access Required/i)).toBeVisible();

    // Sign out candidate
    await page.getByRole("button", { name: /account menu/i }).click();
    await page.getByRole("menuitem", { name: /logout/i }).click();
    await expect(page).toHaveURL(/\/login/);

    // 2. Super Admin signs in -> navigates Admin Console pages
    await page.getByLabel("Email address", { exact: false }).fill(superEmail);
    await page.getByLabel("Password", { exact: true }).fill(passInitial);
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Platform Overview" })).toBeVisible();
    await expect(page.getByText(/Registered Users/i)).toBeVisible();

    // Users page: search candidate, suspend -> login blocked -> reactivate
    await page.goto("/admin/users");
    await page.getByPlaceholder(/search name or email/i).fill(candEmail);
    const candRow = page.locator("tr", { hasText: candEmail });
    await expect(candRow).toBeVisible();
    await candRow.getByRole("button", { name: "Suspend" }).click();
    await expect(candRow.getByRole("button", { name: "Reactivate" })).toBeVisible();

    const blockedCandLogin = await request.post(`${apiBase}/auth/login/`, {
      data: { email: candEmail, password: passUpdated },
    });
    expect(blockedCandLogin.status()).toBe(401);

    await candRow.getByRole("button", { name: "Reactivate" }).click();
    await expect(candRow.getByRole("button", { name: "Suspend" })).toBeVisible();

    // Roles page: promote candidate to moderator & check audit + backups page
    await page.goto("/admin/roles");
    const roleSelect = page.getByLabel(`Role for ${candEmail}`);
    await roleSelect.selectOption("moderator");
    await expect(roleSelect).toHaveValue("moderator");

    await page.goto("/admin/audit-logs");
    await expect(page.getByText("rbac.role_updated").first()).toBeVisible();

    // Create & verify real PostgreSQL pg_dump backup via UI
    await page.getByRole("button", { name: /Create pg_dump Backup/i }).click();
    await expect(page.getByText(/interviewx_db_/i).first()).toBeVisible({ timeout: 30000 });
    await page.getByRole("button", { name: /Verify Archive/i }).first().click();
    await expect(page.getByText(/SHA-256 verified/i).first()).toBeVisible({ timeout: 30000 });

    // Check Analytics, System Health, Usage, Subscriptions, Settings
    await page.goto("/admin/analytics");
    await expect(page.getByText(/Paid Subscription Conversion/i)).toBeVisible();
    await page.goto("/admin/system-health");
    await expect(page.getByText(/PostgreSQL 18/i)).toBeVisible();
    await page.goto("/admin/usage");
    await expect(page.getByText(/Inference Request Logs/i)).toBeVisible();
    await page.goto("/admin/subscriptions");
    await expect(page.getByText(/Free Starter/i).first()).toBeVisible();
    await page.goto("/admin/settings");
    await expect(page.getByText(/Allow Public Registration/i)).toBeVisible();

    expect(pageErrors).toHaveLength(0);
    expect(serverErrors).toHaveLength(0);
  });
});
