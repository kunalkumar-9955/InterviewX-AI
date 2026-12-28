import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProfilePage from "@/app/profile/page";
import { clearAccessToken, getAccessToken, setAccessToken } from "@/lib/token-store";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";
import { authService } from "@/services/auth.service";
import type { User } from "@/types/auth";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/profile",
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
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

function renderProfile(overrides: Partial<AuthContextValue> = {}) {
  const value: AuthContextValue = {
    user: sampleUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
    setUser: vi.fn(),
    ...overrides,
  };
  return {
    ...render(
      <AuthContext.Provider value={value}>
        <ProfilePage />
      </AuthContext.Provider>
    ),
    authValue: value,
  };
}

describe("In-memory Token Store & Profile Updates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAccessToken();
  });

  it("stores access token strictly in memory and never writes to localStorage", () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    setAccessToken("sample-jwt-access");
    expect(getAccessToken()).toBe("sample-jwt-access");
    expect(setItemSpy).not.toHaveBeenCalled();
    clearAccessToken();
    expect(getAccessToken()).toBeNull();
  });

  it("updates profile details through authService and updates auth context", async () => {
    const user = userEvent.setup();
    const updatedUser: User = {
      ...sampleUser,
      full_name: "Priya S.",
      profile: {
        ...sampleUser.profile,
        current_role: "Staff Engineer",
      },
    };
    const updateSpy = vi
      .spyOn(authService, "updateProfile")
      .mockResolvedValueOnce(updatedUser);

    const { authValue } = renderProfile();

    const nameInput = screen.getByLabelText(/full name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Priya S.");

    const roleInput = screen.getByLabelText(/current role/i);
    await user.clear(roleInput);
    await user.type(roleInput, "Staff Engineer");

    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(authValue.setUser).toHaveBeenCalledWith(updatedUser);
    });
    expect(await screen.findByText(/your profile has been saved/i)).toBeInTheDocument();
  });

  it("displays API validation error on profile save failure", async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, "updateProfile").mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        data: {
          success: false,
          message: "Validation failed",
          errors: {
            phone_number: ["Enter a valid phone number."],
          },
        },
      },
    });

    renderProfile();
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(
      (await screen.findAllByText(/enter a valid phone number/i)).length
    ).toBeGreaterThan(0);
  });
});
