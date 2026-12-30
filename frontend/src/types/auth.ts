export interface UserProfile {
  id: string;
  profile_image: string | null;
  phone_number: string;
  education: string;
  current_role: string;
  bio: string;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  full_name: string;
  email: string;
  role?: "candidate" | "moderator" | "admin" | "super_admin" | "institution_admin";
  is_active: boolean;
  is_staff?: boolean;
  date_joined: string;
  last_login: string | null;
  created_at: string;
  updated_at: string;
  profile: UserProfile;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  errors: Record<string, string[] | string> | null;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponseData {
  access: string;
  user: User;
}

export interface RefreshResponseData {
  access: string;
}

export interface UpdateProfilePayload {
  full_name?: string;
  phone_number?: string;
  education?: string;
  current_role?: string;
  bio?: string;
  profile_image?: File | null;
  remove_profile_image?: boolean;
}
