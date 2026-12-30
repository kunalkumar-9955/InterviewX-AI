export type UserRole =
  | "candidate"
  | "moderator"
  | "admin"
  | "super_admin"
  | "institution_admin";

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  monthly_price_cents: number;
  annual_price_cents: number;
  currency: string;
  interviews_limit_monthly: number;
  resumes_limit_monthly: number;
  evaluations_limit_monthly: number;
  placements_limit_monthly: number;
  ai_requests_limit_monthly: number;
  feature_flags: Record<string, boolean>;
  is_active: boolean;
  sort_order: number;
}

export interface SubscriptionSummary {
  id: string;
  user_id?: string;
  user_email?: string;
  user_name?: string;
  plan?: SubscriptionPlan;
  status: string;
  billing_interval: string;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  provider_name?: string;
}

export interface FeatureQuotaSlot {
  used: number;
  reserved: number;
  limit: number;
  remaining: number;
}

export interface UserEntitlement {
  period_key: string;
  plan: SubscriptionPlan;
  subscription: SubscriptionSummary;
  quotas: {
    interviews: FeatureQuotaSlot;
    resumes: FeatureQuotaSlot;
    evaluations: FeatureQuotaSlot;
    placements: FeatureQuotaSlot;
    ai_requests: { used: number; limit: number };
  };
}

export interface UsageTransactionItem {
  id: string;
  feature_type: string;
  action: string;
  amount: number;
  status: string;
  reference_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface PaymentTransactionItem {
  id: string;
  user_id: string;
  user_email: string;
  plan_code: string;
  provider_name: string;
  external_transaction_id: string;
  amount_cents: number;
  currency: string;
  billing_interval: string;
  status: string;
  failure_reason: string;
  created_at: string;
}

export interface BillingEventItem {
  id: string;
  provider_name: string;
  external_event_id: string;
  event_type: string;
  status: string;
  error_message: string;
  processed_at: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  channel: string;
  delivery_status: string;
  action_url: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface CandidateAnalyticsData {
  interviews: { total: number; completed: number };
  placements: { total: number; completed: number; selections: number };
  improvement_plans_count: number;
  recommended_focus_topics: string[];
  rubric_trends: Record<
    string,
    Array<{
      evaluation_id: string;
      date: string;
      target_role: string;
      overall_score: number;
      score_label: string;
    }>
  >;
  compatibility_note: string;
}

export interface AdminUserItem {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  is_staff: boolean;
  date_joined: string;
  last_login: string | null;
  suspended_at: string | null;
  suspended_reason: string;
  plan_code: string;
  plan_name: string;
  subscription_status: string;
}

export interface AIUsageLogItem {
  id: string;
  user_id: string | null;
  user_email: string | null;
  provider_name: string;
  model_name: string;
  request_type: string;
  duration_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_tokens: number | null;
  token_count_source: string;
  actual_cost_usd: string;
  estimated_cost_usd: string;
  memory_mb: number | null;
  status: string;
  failure_reason: string;
  created_at: string;
}

export interface PlatformAuditLogItem {
  id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  correlation_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface PlatformSettingConfig {
  key: string;
  registration_enabled: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  usage_enforcement_enabled: boolean;
  default_ai_provider: string;
  default_ai_model: string;
  payment_provider: string;
  email_notifications_enabled: boolean;
  updated_at: string;
}

export interface DatabaseBackupRecordItem {
  id: string;
  file_name: string;
  file_size_bytes: number;
  checksum_sha256: string;
  status: string;
  verification_notes: string;
  verified_at: string | null;
  created_by_email: string | null;
  created_at: string;
}

export interface SystemHealthReport {
  overall_status: string;
  environment: string;
  debug: boolean;
  database: { status: string; response_time_ms: number | null };
  storage: { status: string; free_gb: number | null; total_gb: number | null };
  ai_provider: {
    provider_name: string;
    model_name: string;
    available: boolean;
    detail: string;
  };
  websocket: { asgi_configured: boolean; channel_backend: string };
  resources: { process_memory_mb: number | null; cpu_count: number | null };
  integrations: {
    email_provider: string;
    email_configured: boolean;
    payment_provider: string;
    payment_configured: boolean;
    error_monitor: string;
    error_monitor_enabled: boolean;
  };
  api_errors_24h: number;
  latest_backup: {
    id: string;
    file_name: string;
    status: string;
    file_size_bytes: number;
    created_at: string;
    verified_at: string | null;
  } | null;
}

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}
