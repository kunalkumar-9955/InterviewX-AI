"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";

interface AdminOverviewData {
  users?: { total_users?: number; active_users?: number; suspended_users?: number; new_7d?: number };
  interviews?: { total?: number; completed?: number; active?: number };
  resumes?: { total?: number; completed?: number };
  evaluations?: { total?: number; completed?: number; avg_score?: number | null };
  placements?: { total?: number; completed?: number };
  proctoring_and_moderation?: {
    pending_reviews?: number;
    pending_appeals?: number;
    pending_deletion_requests?: number;
  };
  ai_usage?: { total_requests?: number; avg_duration_ms?: number; failed_count?: number };
  recent_audits?: Array<{
    id: string;
    action: string;
    actor_email: string;
    created_at: string;
  }>;
  system_health?: {
    overall_status?: string;
    database?: { status?: string; response_time_ms?: number | null };
    ai_provider?: { model_name?: string; available?: boolean };
    integrations?: { payment_provider?: string; payment_configured?: boolean };
    storage?: { free_gb?: number | null };
  };
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const ov = (await saasService.getAdminOverview(30)) as AdminOverviewData;
      setData(ov);
    } catch (err) {
      toast.error(extractApiError(err, "Unable to fetch admin overview.").message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const health = data?.system_health;

  return (
    <AdminShell
      title="Platform Overview"
      description="Live PostgreSQL platform metrics, AI usage telemetry, moderation backlog, and infrastructure health."
    >
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className="h-4 w-4" />
          Refresh Metrics
        </Button>
      </div>

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="bg-slate-900/60">
              <CardHeader className="pb-1">
                <CardDescription>Registered Users</CardDescription>
                <CardTitle className="text-2xl">{data.users?.total_users ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-400">
                Active: {data.users?.active_users ?? 0} · Suspended:{" "}
                {data.users?.suspended_users ?? 0} · New (7d): {data.users?.new_7d ?? 0}
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader className="pb-1">
                <CardDescription>Mock Interviews</CardDescription>
                <CardTitle className="text-2xl">{data.interviews?.total ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-400">
                Completed: {data.interviews?.completed ?? 0} · Active: {data.interviews?.active ?? 0}
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader className="pb-1">
                <CardDescription>Resumes &amp; Evaluations</CardDescription>
                <CardTitle className="text-2xl">
                  {data.resumes?.total ?? 0} / {data.evaluations?.completed ?? 0}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-400">
                Avg Evaluation Score:{" "}
                {data.evaluations?.avg_score !== null && data.evaluations?.avg_score !== undefined
                  ? Number(data.evaluations.avg_score).toFixed(1)
                  : "N/A"}
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader className="pb-1">
                <CardDescription>AI Requests (30d)</CardDescription>
                <CardTitle className="text-2xl">{data.ai_usage?.total_requests ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-400">
                Avg Latency: {data.ai_usage?.avg_duration_ms ?? 0} ms · Failures:{" "}
                {data.ai_usage?.failed_count ?? 0}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">Review &amp; Placement Queues</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-slate-300">
                <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 p-3">
                  <span>Pending Proctoring Reviews</span>
                  <Link href="/admin/proctoring" className="text-sky-400 font-semibold hover:underline">
                    {data.proctoring_and_moderation?.pending_reviews ?? 0} reviews
                  </Link>
                </div>
                <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 p-3">
                  <span>Pending Candidate Appeals</span>
                  <Link href="/admin/proctoring" className="text-sky-400 font-semibold hover:underline">
                    {data.proctoring_and_moderation?.pending_appeals ?? 0} appeals
                  </Link>
                </div>
                <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 p-3">
                  <span>Pending Account Deletion Requests</span>
                  <Link href="/admin/users" className="text-sky-400 font-semibold hover:underline">
                    {data.proctoring_and_moderation?.pending_deletion_requests ?? 0} requests
                  </Link>
                </div>
                <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 p-3">
                  <span>Placement Drives (Total / Completed)</span>
                  <Link href="/admin/placements" className="text-sky-400 font-semibold hover:underline">
                    {data.placements?.total ?? 0} / {data.placements?.completed ?? 0}
                  </Link>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">System Health Snapshot</CardTitle>
                <Badge variant={health?.overall_status === "healthy" ? "success" : "secondary"}>
                  {health?.overall_status || "checking"}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-300">
                <p>
                  Database: <strong>{health?.database?.status}</strong> (
                  {health?.database?.response_time_ms ?? "—"} ms)
                </p>
                <p>
                  Ollama Model ({health?.ai_provider?.model_name}):{" "}
                  <strong>{health?.ai_provider?.available ? "available" : "unavailable"}</strong>
                </p>
                <p>
                  Payment Gateway: <strong>{health?.integrations?.payment_provider}</strong> (
                  {health?.integrations?.payment_configured ? "configured" : "disabled"})
                </p>
                <p>
                  Disk Free: <strong>{health?.storage?.free_gb ?? "—"} GB</strong>
                </p>
                <div className="pt-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href="/admin/system-health">Open Full Health Diagnostics</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base">Recent Administrative Audit Activity</CardTitle>
            </CardHeader>
            <CardContent>
              {!data.recent_audits || data.recent_audits.length === 0 ? (
                <p className="text-xs text-slate-400">No sensitive admin audit events yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.recent_audits.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-medium text-slate-100">{a.action}</span>
                        <span className="ml-2 text-slate-400">by {a.actor_email || "system"}</span>
                      </div>
                      <span className="text-slate-400">
                        {new Date(a.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        <p className="text-sm text-slate-400">Loading platform metrics...</p>
      )}
    </AdminShell>
  );
}
