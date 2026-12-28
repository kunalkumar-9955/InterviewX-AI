import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/dashboard/page";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import type { User } from "@/types/auth";

const mockReplace = vi.fn();
let mockPathname = "/dashboard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: mockReplace,
  }),
  usePathname: () => mockPathname,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/services/resume.service", () => ({
  resumeService: {
    listResumes: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/services/interview.service", () => ({
  interviewService: {
    listSessions: vi.fn().mockResolvedValue([]),
  },
}));

const sampleUser: User = {
  id: "11111111-1111-1111-1111-111111111111",
  full_name: "Priya Sharma",
  email: "priya@example.com",
  is_active: true,
  date_joined: "2026-01-10T10:00:00Z",
  last_login: "2026-01-15T10:00:00Z",
  created_at: "2026-01-10T10:00:00Z",
  updated_at: "2026-01-15T10:00:00Z",
  profile: {
    id: "22222222-2222-2222-2222-222222222222",
    profile_image: null,
    phone_number: "+1 555-123-4567",
    education: "B.Tech Computer Science",
    current_role: "Software Engineer",
    bio: "Preparing for backend architecture interviews.",
    created_at: "2026-01-10T10:00:00Z",
    updated_at: "2026-01-15T10:00:00Z",
  },
};

function renderDashboard(overrides: Partial<AuthContextValue> = {}) {
  const value: AuthContextValue = {
    user: sampleUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshUser: vi.fn(),
    setUser: vi.fn(),
    ...overrides,
  };
  return {
    ...render(
      <AuthContext.Provider value={value}>
        <DashboardPage />
      </AuthContext.Provider>
    ),
    authValue: value,
  };
}

describe("Protected Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/dashboard";
  });

  it("redirects unauthenticated users to login", async () => {
    renderDashboard({ user: null, isAuthenticated: false, isLoading: false });

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/login?next=%2Fdashboard");
    });
    expect(screen.queryByText(/welcome back/i)).not.toBeInTheDocument();
  });

  it("renders user profile information and coming soon placeholders without fake metrics", () => {
    renderDashboard();

    expect(screen.getByText(/welcome back, priya sharma/i)).toBeInTheDocument();
    expect(screen.getAllByText("priya@example.com").length).toBeGreaterThan(0);
    expect(screen.getByText("Software Engineer")).toBeInTheDocument();
    expect(screen.getByText("B.Tech Computer Science")).toBeInTheDocument();
    expect(screen.getAllByText(/coming soon/i).length).toBeGreaterThan(0);
  });

  it("logs out and redirects to login when logout is clicked", async () => {
    const user = userEvent.setup();
    const logoutMock = vi.fn().mockResolvedValue(undefined);
    renderDashboard({ logout: logoutMock });

    const logoutButtons = screen.getAllByRole("button", { name: /logout/i });
    await user.click(logoutButtons[0]);

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith("/login");
    });
  });

  it("includes responsive mobile navigation menu toggle", async () => {
    const user = userEvent.setup();
    renderDashboard();

    const menuButton = screen.getByRole("button", { name: /open navigation menu/i });
    expect(menuButton).toHaveClass("md:hidden");
    await user.click(menuButton);
    expect(screen.getByRole("button", { name: /close navigation menu/i })).toBeInTheDocument();
  });
});
