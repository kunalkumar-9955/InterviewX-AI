import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AdminOverviewPage from "@/app/admin/page";
import BillingPage from "@/app/billing/page";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import type { User } from "@/types/auth";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin",
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/services/saas.service", () => ({
  saasService: {
    listNotifications: vi.fn().mockResolvedValue({ notifications: [], unread_count: 0 }),
    listPlans: vi.fn().mockResolvedValue({
      plans: [
        {
          id: "plan-free",
          code: "free",
          name: "Free Starter",
          description: "Starter tier",
          monthly_price_cents: 0,
          annual_price_cents: 0,
          currency: "USD",
          interviews_limit_monthly: 5,
          resumes_limit_monthly: 5,
          evaluations_limit_monthly: 10,
          placements_limit_monthly: 5,
          ai_requests_limit_monthly: 120,
          feature_flags: {},
          is_active: true,
          sort_order: 1,
        },
      ],
      payment_gateway: { provider_name: "disabled", configured: false },
    }),
    getMySubscription: vi.fn().mockResolvedValue({
      entitlement: {
        period_key: "2026-12",
        plan: {
          id: "plan-free",
          code: "free",
          name: "Free Starter",
          description: "Starter tier",
          monthly_price_cents: 0,
          annual_price_cents: 0,
          currency: "USD",
          interviews_limit_monthly: 5,
          resumes_limit_monthly: 5,
          evaluations_limit_monthly: 10,
          placements_limit_monthly: 5,
          ai_requests_limit_monthly: 120,
          feature_flags: {},
          is_active: true,
          sort_order: 1,
        },
        subscription: {
          id: "sub-1",
          status: "active",
          billing_interval: "monthly",
          current_period_start: null,
          current_period_end: null,
          cancel_at_period_end: false,
        },
        quotas: {
          interviews: { used: 1, reserved: 0, limit: 5, remaining: 4 },
          resumes: { used: 2, reserved: 0, limit: 5, remaining: 3 },
          evaluations: { used: 1, reserved: 0, limit: 10, remaining: 9 },
          placements: { used: 0, reserved: 0, limit: 5, remaining: 5 },
          ai_requests: { used: 4, limit: 120 },
        },
      },
      usage_transactions: [],
      payment_transactions: [],
      payment_gateway: { provider_name: "disabled", configured: false },
    }),
    getAdminOverview: vi.fn().mockResolvedValue({
      users: { total_users: 12, active_users: 11, suspended_users: 1, new_7d: 3 },
      interviews: { total: 24, completed: 19, active: 1 },
      resumes: { total: 14, completed: 14 },
      evaluations: { total: 19, completed: 18, avg_score: 79.4 },
      placements: { total: 6, completed: 3 },
      proctoring_and_moderation: {
        pending_reviews: 2,
        pending_appeals: 1,
        pending_deletion_requests: 0,
      },
      ai_usage: { total_requests: 85, avg_duration_ms: 420, failed_count: 1 },
      recent_audits: [],
      system_health: {
        overall_status: "healthy",
        database: { status: "connected", response_time_ms: 3.1 },
        ai_provider: { model_name: "qwen3:4b", available: true },
        integrations: { payment_provider: "disabled", payment_configured: false },
        storage: { free_gb: 112.4 },
      },
    }),
  },
}));

const baseUser: User = {
  id: "u-1",
  full_name: "Candidate Test",
  email: "cand@example.com",
  role: "candidate",
  is_active: true,
  is_staff: false,
  date_joined: "2026-12-01T00:00:00Z",
  last_login: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  profile: {
    id: "p-1",
    profile_image: null,
    phone_number: "",
    education: "",
    current_role: "",
    bio: "",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
};

function withAuth(ui: React.ReactNode, user: User) {
  const val: AuthContextValue = {
    user,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
    setUser: vi.fn(),
  };
  return render(<AuthContext.Provider value={val}>{ui}</AuthContext.Provider>);
}

describe("Phase 8 SaaS Billing & Super Admin Console", () => {
  it("renders billing quotas and honest disabled payment notice", async () => {
    withAuth(<BillingPage />, baseUser);
    await waitFor(() => {
      expect(screen.getByText(/Current Plan: Free Starter/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Payment Gateway Status: DISABLED \(Unconfigured\)/i)).toBeInTheDocument();
    expect(screen.getByText("1 / 5")).toBeInTheDocument();
  });

  it("denies non-admin candidate from viewing Admin Console metrics", async () => {
    withAuth(<AdminOverviewPage />, baseUser);
    await waitFor(() => {
      expect(screen.getByText(/Administrator Access Required/i)).toBeInTheDocument();
    });
  });

  it("renders live admin metrics for super_admin role", async () => {
    withAuth(<AdminOverviewPage />, { ...baseUser, role: "super_admin", is_staff: true });
    await waitFor(() => {
      expect(screen.getByText("Platform Overview")).toBeInTheDocument();
      expect(screen.getByText("12")).toBeInTheDocument();
    });
    expect(screen.getByText(/2 pending_reviews|2 reviews/i)).toBeInTheDocument();
  });
});
