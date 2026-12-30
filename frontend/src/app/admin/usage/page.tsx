"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type { AIUsageLogItem } from "@/types/saas";

interface AIUsageSummary {
  ai_period_windows?: {
    daily_requests?: number;
    weekly_requests?: number;
    monthly_requests?: number;
  };
}

export default function AdminUsagePage() {
  const [logs, setLogs] = useState<AIUsageLogItem[]>([]);
  const [summary, setSummary] = useState<AIUsageSummary | null>(null);
  const [requestType, setRequestType] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  useEffect(() => {
    saasService
      .listAdminAIUsage({ request_type: requestType, status: statusFilter })
      .then((res) => {
        setLogs(res.logs);
        setSummary(res.summary);
      })
      .catch((err) => toast.error(extractApiError(err, "Failed to load AI usage logs.").message));
  }, [requestType, statusFilter]);

  const windows = summary?.ai_period_windows;

  return (
    <AdminShell
      title="AI Usage, Latency & Cost Telemetry"
      description="Token provenance (provider vs estimated vs unavailable), Ollama latency, process memory, and local compute estimates."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-slate-900/60">
          <CardHeader className="pb-1">
            <CardDescription>Daily AI Requests (24h)</CardDescription>
            <CardTitle className="text-2xl">{windows?.daily_requests ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-slate-900/60">
          <CardHeader className="pb-1">
            <CardDescription>Weekly AI Requests (7d)</CardDescription>
            <CardTitle className="text-2xl">{windows?.weekly_requests ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-slate-900/60">
          <CardHeader className="pb-1">
            <CardDescription>Monthly AI Requests (30d)</CardDescription>
            <CardTitle className="text-2xl">{windows?.monthly_requests ?? 0}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="bg-slate-900/60">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Inference Request Logs</CardTitle>
            <CardDescription>
              Local Ollama API billing is $0.000000; estimated compute uses configured token rates.
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <select
              aria-label="Filter request type"
              value={requestType}
              onChange={(e) => setRequestType(e.target.value)}
              className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200"
            >
              <option value="">All Types</option>
              <option value="resume_analysis">Resume Analysis</option>
              <option value="interview_opening">Interview Opening</option>
              <option value="interview_turn">Interview Turn</option>
              <option value="evaluation">Evaluation</option>
            </select>
            <select
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200"
            >
              <option value="">All Status</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
              <option value="timeout">Timeout</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-xs text-slate-400">No AI usage events logged matching filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-2 py-2">User</th>
                    <th className="px-2 py-2">Model</th>
                    <th className="px-2 py-2">Type</th>
                    <th className="px-2 py-2">Tokens (In/Out)</th>
                    <th className="px-2 py-2">Source</th>
                    <th className="px-2 py-2">Latency</th>
                    <th className="px-2 py-2">Est. Cost</th>
                    <th className="px-2 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-2 py-2 text-slate-200">{l.user_email || "system"}</td>
                      <td className="px-2 py-2 text-slate-300">
                        {l.provider_name}/{l.model_name}
                      </td>
                      <td className="px-2 py-2 text-slate-300">{l.request_type}</td>
                      <td className="px-2 py-2 text-slate-300">
                        {l.input_tokens ?? "—"} / {l.output_tokens ?? "—"}
                      </td>
                      <td className="px-2 py-2 text-slate-400">{l.token_count_source}</td>
                      <td className="px-2 py-2 text-slate-300">{l.duration_ms} ms</td>
                      <td className="px-2 py-2 text-slate-300">${l.estimated_cost_usd}</td>
                      <td className="px-2 py-2">
                        <Badge variant={l.status === "success" ? "success" : "destructive"}>
                          {l.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </AdminShell>
  );
}
