import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import LoginPage from "@/app/(auth)/login/page";
import RegisterPage from "@/app/(auth)/register/page";
import { AuthContext, type AuthContextValue } from "@/providers/auth-provider";

const mockPush = vi.fn();
const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/login",
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function renderWithAuth(ui: React.ReactElement, overrides: Partial<AuthContextValue> = {}) {
  const value: AuthContextValue = {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
    setUser: vi.fn(),
    ...overrides,
  };
  return {
    ...render(<AuthContext.Provider value={value}>{ui}</AuthContext.Provider>),
    authValue: value,
  };
}

describe("Registration Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates required fields, email format, password strength, and password confirmation", async () => {
    const user = userEvent.setup();
    const { authValue } = renderWithAuth(<RegisterPage />);

    await user.type(screen.getByLabelText(/full name/i), "A");
    await user.type(screen.getByLabelText(/email address/i), "invalid-email");
    await user.type(screen.getByLabelText(/^password$/i), "short");
    await user.type(screen.getByLabelText(/confirm password/i), "different");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText(/full name must be at least 2 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password must be at least 8 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(authValue.register).not.toHaveBeenCalled();
  });

  it("displays API errors when registration fails", async () => {
    const user = userEvent.setup();
    const registerMock = vi.fn().mockRejectedValue({
      isAxiosError: true,
      response: {
        data: {
          success: false,
          message: "Validation failed",
          errors: { email: ["An account with this email already exists."] },
        },
      },
    });

    renderWithAuth(<RegisterPage />, { register: registerMock });

    await user.type(screen.getByLabelText(/full name/i), "Alex Mercer");
    await user.type(screen.getByLabelText(/email address/i), "alex@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "StrongPass123!");
    await user.type(screen.getByLabelText(/confirm password/i), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledTimes(1);
    });
    expect(
      (await screen.findAllByText(/an account with this email already exists/i)).length
    ).toBeGreaterThan(0);
  });
});

describe("Login Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates email and password before submitting", async () => {
    const user = userEvent.setup();
    const { authValue } = renderWithAuth(<LoginPage />);

    await user.type(screen.getByLabelText(/email address/i), "bad-email");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    expect(authValue.login).not.toHaveBeenCalled();
  });

  it("submits credentials and redirects to dashboard on success", async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockResolvedValue({
      id: "user-1",
      full_name: "Alex Mercer",
      email: "alex@example.com",
    });

    renderWithAuth(<LoginPage />, { login: loginMock });

    await user.type(screen.getByLabelText(/email address/i), "alex@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(loginMock).toHaveBeenCalledWith({
        email: "alex@example.com",
        password: "StrongPass123!",
      });
      expect(mockReplace).toHaveBeenCalledWith("/dashboard");
    });
  });

  it("displays API error message on invalid credentials", async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockRejectedValue({
      isAxiosError: true,
      response: {
        data: {
          success: false,
          message: "Invalid email or password.",
          errors: { detail: "Invalid email or password." },
        },
      },
    });

    renderWithAuth(<LoginPage />, { login: loginMock });

    await user.type(screen.getByLabelText(/email address/i), "alex@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "WrongPass123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/invalid email or password/i);
  });
});
