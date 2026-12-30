"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type { SystemHealthReport } from "@/types/saas";

export default function AdminSystemHealthPage() {
  const [health, setHealth] = useState<SystemHealthReport | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      setHealth(await saasService.getSystemHealth());
    } catch (err) {
      toast.error(extractApiError(err, "Failed to inspect system health.").message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <AdminShell
      title="System Health & Dependency Readiness"
      description="Real-time checks across PostgreSQL, local Ollama inference, ASGI Channels, billing gateway, and server resources."
    >
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw className="h-4 w-4" />
          Re-Check Dependencies
        </Button>
      </div>

      {health ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardDescription>Overall Platform Status</CardDescription>
              <CardTitle className="flex items-center justify-between">
                <span className="capitalize">{health.overall_status}</span>
                <Badge variant={health.overall_status === "healthy" ? "success" : "secondary"}>
                  {health.environment}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">
              DEBUG: {String(health.debug)} · CPUs: {health.resources?.cpu_count ?? "N/A"} · RAM:{" "}
              {health.resources?.process_memory_mb ?? "N/A"} MB
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardDescription>PostgreSQL 18</CardDescription>
              <CardTitle className="flex items-center justify-between">
                <span className="capitalize">{health.database?.status}</span>
                <Badge variant={health.database?.status === "connected" ? "success" : "destructive"}>
                  {health.database?.response_time_ms ?? "—"} ms
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">
              Connection pool &amp; query health verified via SELECT 1.
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardDescription>AI Provider ({health.ai_provider?.provider_name})</CardDescription>
              <CardTitle className="flex items-center justify-between">
                <span>{health.ai_provider?.model_name}</span>
                <Badge variant={health.ai_provider?.available ? "success" : "secondary"}>
                  {health.ai_provider?.available ? "available" : "unavailable"}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">
              {health.ai_provider?.detail || "Model reachability check."}
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardDescription>WebSocket ASGI &amp; Channels</CardDescription>
              <CardTitle className="text-base">
                {health.websocket?.asgi_configured ? "Configured" : "Disabled"} (
                {health.websocket?.channel_backend || "default"})
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">
              Latest Backup: {health.latest_backup ? `${health.latest_backup.file_name} (${health.latest_backup.status})` : "None recorded"}
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardDescription>Payment &amp; Email Adapters</CardDescription>
              <CardTitle className="text-base capitalize">
                Pay: {health.integrations?.payment_provider} (
                {health.integrations?.payment_configured ? "configured" : "disabled"})
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">
              Email: {health.integrations?.email_provider} (
              {health.integrations?.email_configured ? "configured" : "disabled"})
            </CardContent>
          </Card>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardDescription>Host Storage &amp; Error Tracking</CardDescription>
              <CardTitle className="text-base capitalize">
                {health.storage?.status} · {health.storage?.free_gb ?? "—"} GB free
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">
              Monitor: {health.integrations?.error_monitor} (
              {health.integrations?.error_monitor_enabled ? "enabled" : "local log only"}) · 24h
              Errors: {health.api_errors_24h ?? 0}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </AdminShell>
  );
}
