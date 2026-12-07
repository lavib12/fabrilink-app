import { apiClient } from "../client";
import type { AuthPayload, User } from "../types";

export interface RegisterInput {
  email: string;
  phone: string;
  password: string;
  role: "FACTORY" | "BUYER";
  company_name: string;
  first_name?: string;
  last_name?: string;
  preferred_language?: "bn" | "en";
}

export interface ProfileUpdate {
  first_name?: string;
  last_name?: string;
  designation?: string;
  preferred_language?: "bn" | "en";
}

export const authApi = {
  async login(email: string, password: string): Promise<AuthPayload> {
    const res = await apiClient.post("/auth/login/", { email, password });
    return res.data.data;
  },
  async register(input: RegisterInput): Promise<AuthPayload> {
    const res = await apiClient.post("/auth/register/", input);
    return res.data.data;
  },
  async me(): Promise<User> {
    const res = await apiClient.get("/auth/me/");
    return res.data.data;
  },
  async updateProfile(input: ProfileUpdate): Promise<User> {
    const res = await apiClient.patch("/auth/me/", input);
    return res.data.data;
  },
  async logout(refresh: string | null): Promise<void> {
    await apiClient.post("/auth/logout/", refresh ? { refresh } : {});
  },
  /** Asks for a 6-digit reset code. `emailed` is false when the server can't send email yet. */
  async requestPasswordReset(email: string): Promise<{ message: string; emailed: boolean }> {
    const res = await apiClient.post("/auth/password-reset/", { email });
    return { message: res.data.message, emailed: Boolean(res.data.data?.emailed) };
  },
  async confirmPasswordReset(email: string, code: string, newPassword: string): Promise<string> {
    const res = await apiClient.post("/auth/password-reset/confirm/", { email, code, new_password: newPassword });
    return res.data.message;
  },
  /** Admin: open reset codes, to read out over the phone to the account's own number. */
  async passwordResetCodes(): Promise<PasswordResetCode[]> {
    const res = await apiClient.get("/auth/admin/password-resets/");
    return res.data.data;
  },
};

export interface PasswordResetCode {
  id: string;
  email: string;
  phone: string;
  company_name: string;
  code: string;
  created_at: string;
  expires_at: string;
}
