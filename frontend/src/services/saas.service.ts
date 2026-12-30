import { apiClient } from "@/lib/api-client";
import type { ApiResponse } from "@/types/auth";
import type {
  AdminUserItem,
  AIUsageLogItem,
  BillingEventItem,
  CandidateAnalyticsData,
  DatabaseBackupRecordItem,
  NotificationItem,
  PaginationMeta,
  PaymentTransactionItem,
  PlatformAuditLogItem,
  PlatformSettingConfig,
  SubscriptionPlan,
  SubscriptionSummary,
  SystemHealthReport,
  UsageTransactionItem,
  UserEntitlement,
  UserRole,
} from "@/types/saas";

function unwrap<T>(resp: { data: ApiResponse<T> }): T {
  if (!resp.data.success || resp.data.data === null) {
    throw new Error(resp.data.message || "Request failed.");
  }
  return resp.data.data;
}

export const saasService = {
  async listPlans(): Promise<{
    plans: SubscriptionPlan[];
    payment_gateway: { provider_name: string; configured: boolean };
  }> {
    return unwrap(await apiClient.get("/saas/plans/"));
  },

  async getMySubscription(): Promise<{
    entitlement: UserEntitlement;
    usage_transactions: UsageTransactionItem[];
    payment_transactions: PaymentTransactionItem[];
    payment_gateway: { provider_name: string; configured: boolean };
  }> {
    return unwrap(await apiClient.get("/saas/me/subscription/"));
  },

  async changePlan(payload: {
    plan_code: string;
    billing_interval?: "monthly" | "annual";
  }): Promise<{
    subscription?: SubscriptionSummary;
    checkout: Record<string, unknown>;
  }> {
    return unwrap(await apiClient.post("/saas/me/subscription/change/", payload));
  },

  async cancelSubscription(immediate = false): Promise<SubscriptionSummary> {
    return unwrap(await apiClient.post("/saas/me/subscription/cancel/", { immediate }));
  },

  async getCandidateAnalytics(): Promise<CandidateAnalyticsData> {
    return unwrap(await apiClient.get("/saas/me/analytics/"));
  },

  async listNotifications(): Promise<{
    notifications: NotificationItem[];
    unread_count: number;
  }> {
    return unwrap(await apiClient.get("/saas/me/notifications/"));
  },

  async markNotificationsRead(notificationId?: string): Promise<{ marked_read: number }> {
    return unwrap(
      await apiClient.post(
        "/saas/me/notifications/",
        notificationId ? { notification_id: notificationId } : {}
      )
    );
  },

  async changePassword(payload: {
    current_password: string;
    new_password: string;
    confirm_new_password: string;
  }): Promise<void> {
    await apiClient.post("/auth/change-password/", payload);
  },

  async requestAccountDeletion(reason: string): Promise<Record<string, unknown>> {
    return unwrap(await apiClient.post("/users/me/deletion-request/", { reason }));
  },

  async getDeletionRequestStatus(): Promise<{
    requests: Array<{
      id: string;
      status: string;
      reason: string;
      notes: string;
      created_at: string;
    }>;
  }> {
    return unwrap(await apiClient.get("/users/me/deletion-request/"));
  },

  // --- Admin & Super Admin ---

  async getAdminOverview(days = 30): Promise<Record<string, unknown>> {
    return unwrap(await apiClient.get(`/saas/admin/overview/?days=${days}`));
  },

  async getAdminAnalytics(days = 30): Promise<Record<string, unknown>> {
    return unwrap(await apiClient.get(`/saas/admin/analytics/?days=${days}`));
  },

  async getSystemHealth(): Promise<SystemHealthReport> {
    return unwrap(await apiClient.get("/saas/admin/health/"));
  },

  async listAdminUsers(params?: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
  }): Promise<{ users: AdminUserItem[]; pagination: PaginationMeta }> {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.role) q.set("role", params.role);
    if (params?.status) q.set("status", params.status);
    if (params?.page) q.set("page", String(params.page));
    return unwrap(await apiClient.get(`/saas/admin/users/?${q.toString()}`));
  },

  async getAdminUserDetail(userId: string): Promise<Record<string, unknown>> {
    return unwrap(await apiClient.get(`/saas/admin/users/${userId}/`));
  },

  async updateUserStatus(
    userId: string,
    action: "suspend" | "reactivate",
    reason = ""
  ): Promise<{ user: AdminUserItem }> {
    return unwrap(
      await apiClient.post(`/saas/admin/users/${userId}/status/`, { action, reason })
    );
  },

  async updateUserRole(userId: string, role: UserRole): Promise<{ user: AdminUserItem }> {
    return unwrap(await apiClient.post(`/saas/admin/users/${userId}/role/`, { role }));
  },

  async listDeletionRequests(): Promise<{
    requests: Array<{
      id: string;
      user_id: string;
      user_email: string;
      user_name: string;
      reason: string;
      status: string;
      notes: string;
      created_at: string;
    }>;
  }> {
    return unwrap(await apiClient.get("/saas/admin/deletion-requests/"));
  },

  async resolveDeletionRequest(
    reqId: string,
    status: "approved" | "rejected" | "completed",
    notes = ""
  ): Promise<Record<string, unknown>> {
    return unwrap(
      await apiClient.post(`/saas/admin/deletion-requests/${reqId}/resolve/`, {
        status,
        notes,
      })
    );
  },

  async listAdminPlans(): Promise<{ plans: SubscriptionPlan[] }> {
    return unwrap(await apiClient.get("/saas/admin/plans/"));
  },

  async createAdminPlan(payload: Partial<SubscriptionPlan>): Promise<SubscriptionPlan> {
    return unwrap(await apiClient.post("/saas/admin/plans/", payload));
  },

  async updateAdminPlan(
    planId: string,
    payload: Partial<SubscriptionPlan>
  ): Promise<SubscriptionPlan> {
    return unwrap(await apiClient.patch(`/saas/admin/plans/${planId}/`, payload));
  },

  async listAdminSubscriptions(page = 1): Promise<{
    subscriptions: SubscriptionSummary[];
    pagination: PaginationMeta;
    transactions: PaymentTransactionItem[];
    billing_events: BillingEventItem[];
  }> {
    return unwrap(await apiClient.get(`/saas/admin/subscriptions/?page=${page}`));
  },

  async assignUserPlan(payload: {
    user_id: string;
    plan_code: string;
    billing_interval?: string;
  }): Promise<SubscriptionSummary> {
    return unwrap(await apiClient.post("/saas/admin/subscriptions/assign/", payload));
  },

  async listAdminAIUsage(params?: {
    request_type?: string;
    status?: string;
    page?: number;
  }): Promise<{
    logs: AIUsageLogItem[];
    pagination: PaginationMeta;
    summary: Record<string, unknown>;
  }> {
    const q = new URLSearchParams();
    if (params?.request_type) q.set("request_type", params.request_type);
    if (params?.status) q.set("status", params.status);
    if (params?.page) q.set("page", String(params.page));
    return unwrap(await apiClient.get(`/saas/admin/ai-usage/?${q.toString()}`));
  },

  async listAuditLogs(params?: {
    action?: string;
    search?: string;
    page?: number;
  }): Promise<{ logs: PlatformAuditLogItem[]; pagination: PaginationMeta }> {
    const q = new URLSearchParams();
    if (params?.action) q.set("action", params.action);
    if (params?.search) q.set("search", params.search);
    if (params?.page) q.set("page", String(params.page));
    return unwrap(await apiClient.get(`/saas/admin/audit-logs/?${q.toString()}`));
  },

  async getPlatformSettings(): Promise<PlatformSettingConfig> {
    return unwrap(await apiClient.get("/saas/admin/settings/"));
  },

  async updatePlatformSettings(
    payload: Partial<PlatformSettingConfig>
  ): Promise<PlatformSettingConfig> {
    return unwrap(await apiClient.patch("/saas/admin/settings/", payload));
  },

  async listBackups(): Promise<{
    backups: DatabaseBackupRecordItem[];
    orphan_files: { orphan_count: number; deleted: boolean; sample: string[] };
  }> {
    return unwrap(await apiClient.get("/saas/admin/backups/"));
  },

  async createBackup(notes = ""): Promise<DatabaseBackupRecordItem> {
    return unwrap(await apiClient.post("/saas/admin/backups/", { notes }));
  },

  async verifyBackup(
    backupId: string,
    testIsolatedRestore = false
  ): Promise<DatabaseBackupRecordItem> {
    return unwrap(
      await apiClient.post(`/saas/admin/backups/${backupId}/verify/`, {
        test_isolated_restore: testIsolatedRestore,
      })
    );
  },

  async listAdminOperations(
    resource: "interviews" | "resumes" | "evaluations" | "placements",
    params?: { search?: string; page?: number }
  ): Promise<{ items: Array<Record<string, unknown>>; pagination: PaginationMeta }> {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.page) q.set("page", String(params.page));
    return unwrap(await apiClient.get(`/saas/admin/operations/${resource}/?${q.toString()}`));
  },
};
