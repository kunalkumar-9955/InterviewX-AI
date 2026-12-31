import { expect, test } from "@playwright/test";

test.describe("InterviewX AI Phase 1 End-to-End Authentication & Profile Flow", () => {
  test("register, log in, open dashboard, update profile, refresh token, log out, and verify route protection", async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (error) => {
      pageErrors.push(error);
    });
    page.on("response", (response) => {
      if (response.status() >= 500) {
        serverErrors.push(`${response.status()} ${response.url()}`);
      }
    });

    const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `e2e.candidate.${uniqueSuffix}@example.com`;
    const fullName = "E2E Candidate";
    const updatedName = "E2E Updated Candidate";
    const password = "StrongPassword123!";

    // 1. Landing page renders branding and auth links
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /InterviewX AI/i })).toBeVisible();

    // 2. Register a new user
    await page.goto("/register");
    await page.getByLabel("Full name").fill(fullName);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/login\?registered=true/);

    // 3. Log in
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();

    // 4. Open dashboard
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(
      page.getByRole("heading", { name: new RegExp(`Welcome back, ${fullName}`) })
    ).toBeVisible();

    // Ensure no refresh token is stored in localStorage
    const localStorageKeys = await page.evaluate(() => Object.keys(window.localStorage));
    expect(localStorageKeys.join(",")).not.toMatch(/refresh/i);

    // 5. Update profile
    await page.getByRole("link", { name: "Edit Profile" }).click();
    await expect(page).toHaveURL(/\/profile/);

    await page.getByLabel("Full name").fill(updatedName);
    await page.getByLabel("Current role").fill("Senior Full-Stack Engineer");
    await page.getByLabel("Education").fill("B.S. Computer Science");
    await page.getByLabel("Phone number").fill("+1 555-234-5678");
    await page.getByLabel("Bio").fill("Verified end-to-end profile update.");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("Your profile has been saved.")).toBeVisible();

    // 6. Reload profile page to verify PostgreSQL persistence + HttpOnly cookie token refresh
    const refreshResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/v1/auth/token/refresh/") && res.request().method() === "POST"
    );
    await page.reload();
    const refreshResponse = await refreshResponsePromise;
    expect(refreshResponse.status()).toBe(200);

    await expect(page.getByLabel("Full name")).toHaveValue(updatedName);
    await expect(page.getByLabel("Current role")).toHaveValue("Senior Full-Stack Engineer");

    // 7. Log out
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login/);

    // 8. Confirm protected routes are no longer accessible
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login/);

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
