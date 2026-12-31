import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/dashboard/page";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import { ThemeProvider } from "@/providers/theme-provider";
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
      <ThemeProvider>
        <AuthContext.Provider value={value}>
          <DashboardPage />
        </AuthContext.Provider>
      </ThemeProvider>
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

  it("renders user profile information and capability statuses cleanly", () => {
    renderDashboard();

    expect(screen.getByText(/welcome back, priya sharma/i)).toBeInTheDocument();
    expect(screen.getAllByText("priya@example.com").length).toBeGreaterThan(0);
    expect(screen.getByText("Software Engineer")).toBeInTheDocument();
    expect(screen.getByText("B.Tech Computer Science")).toBeInTheDocument();
    expect(screen.getAllByText(/available now/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/coming soon/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/2026 kunal kumar/i)).toBeInTheDocument();
  });

  it("logs out and redirects to login when logout is clicked from account menu", async () => {
    const user = userEvent.setup();
    const logoutMock = vi.fn().mockResolvedValue(undefined);
    renderDashboard({ logout: logoutMock });

    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /logout/i }));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith("/login");
    });
  });

  it("toggles between dark and light themes and persists choice", async () => {
    const storageMap = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => storageMap.get(key) ?? null,
        setItem: (key: string, val: string) => {
          storageMap.set(key, val);
        },
        removeItem: (key: string) => {
          storageMap.delete(key);
        },
      },
    });
    const user = userEvent.setup();
    renderDashboard();

    const toggle = screen.getByRole("button", { name: /switch to light mode/i });
    await user.click(toggle);

    expect(storageMap.get("interviewx_theme")).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(screen.getByRole("button", { name: /switch to dark mode/i })).toBeInTheDocument();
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
