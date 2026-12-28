import { apiClient, refreshAccessToken } from "@/lib/api-client";
import { clearAccessToken, setAccessToken } from "@/lib/token-store";
import type {
  ApiResponse,
  LoginPayload,
  LoginResponseData,
  RegisterPayload,
  UpdateProfilePayload,
  User,
} from "@/types/auth";

export const authService = {
  async register(payload: RegisterPayload): Promise<ApiResponse<{ user: User }>> {
    const { data } = await apiClient.post<ApiResponse<{ user: User }>>(
      "/auth/register/",
      payload
    );
    return data;
  },

  async login(payload: LoginPayload): Promise<LoginResponseData> {
    const { data } = await apiClient.post<ApiResponse<LoginResponseData>>(
      "/auth/login/",
      payload
    );
    if (!data.data?.access || !data.data?.user) {
      throw new Error(data.message || "Authentication failed.");
    }
    setAccessToken(data.data.access);
    return data.data;
  },

  async refresh(): Promise<string | null> {
    return refreshAccessToken();
  },

  async logout(): Promise<void> {
    try {
      await apiClient.post<ApiResponse<null>>("/auth/logout/");
    } finally {
      clearAccessToken();
    }
  },

  async getCurrentUser(): Promise<User> {
    const { data } = await apiClient.get<ApiResponse<User>>("/users/me/");
    if (!data.data) {
      throw new Error(data.message || "Failed to load user profile.");
    }
    return data.data;
  },

  async updateProfile(payload: UpdateProfilePayload): Promise<User> {
    if (payload.profile_image instanceof File) {
      const formData = new FormData();
      if (payload.full_name !== undefined) formData.append("full_name", payload.full_name);
      if (payload.phone_number !== undefined) formData.append("phone_number", payload.phone_number);
      if (payload.education !== undefined) formData.append("education", payload.education);
      if (payload.current_role !== undefined) formData.append("current_role", payload.current_role);
      if (payload.bio !== undefined) formData.append("bio", payload.bio);
      formData.append("profile_image", payload.profile_image);

      const { data } = await apiClient.patch<ApiResponse<User>>("/users/me/", formData);
      if (!data.data) {
        throw new Error(data.message || "Failed to update profile.");
      }
      return data.data;
    }

    const body: Record<string, unknown> = { ...payload };
    delete body.profile_image;

    const { data } = await apiClient.patch<ApiResponse<User>>("/users/me/", body);
    if (!data.data) {
      throw new Error(data.message || "Failed to update profile.");
    }
    return data.data;
  },
};
