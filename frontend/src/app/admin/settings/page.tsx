"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type { PlatformSettingConfig } from "@/types/saas";

export default function AdminSettingsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const [cfg, setCfg] = useState<PlatformSettingConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    saasService
      .getPlatformSettings()
      .then(setCfg)
      .catch((err) => toast.error(extractApiError(err, "Failed to load platform settings.").message));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!cfg) return;
    setSaving(true);
    try {
      const updated = await saasService.updatePlatformSettings({
        registration_enabled: cfg.registration_enabled,
        maintenance_mode: cfg.maintenance_mode,
        maintenance_message: cfg.maintenance_message,
        usage_enforcement_enabled: cfg.usage_enforcement_enabled,
        default_ai_provider: cfg.default_ai_provider,
        default_ai_model: cfg.default_ai_model,
        payment_provider: cfg.payment_provider,
        email_notifications_enabled: cfg.email_notifications_enabled,
      });
      setCfg(updated);
      toast.success("Platform configuration saved and audited.");
    } catch (err) {
      toast.error(extractApiError(err, "Could not update platform settings.").message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      title="Platform Settings & Feature Toggles"
      description="Control public registration, maintenance mode, monthly quota enforcement, and provider selection."
    >
      {cfg ? (
        <Card className="bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base">Global Runtime Controls</CardTitle>
            <CardDescription>
              {isSuperAdmin
                ? "Changes apply immediately and are written to the platform audit log."
                : "Read-only mode: Super Admin role is required to modify global settings."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 rounded border border-slate-800 bg-slate-950/60 p-3">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={cfg.registration_enabled}
                    onChange={(e) =>
                      setCfg({ ...cfg, registration_enabled: e.target.checked })
                    }
                  />
                  <span>Allow Public Registration</span>
                </label>

                <label className="flex items-center gap-2 rounded border border-slate-800 bg-slate-950/60 p-3">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={cfg.usage_enforcement_enabled}
                    onChange={(e) =>
                      setCfg({ ...cfg, usage_enforcement_enabled: e.target.checked })
                    }
                  />
                  <span>Enforce Monthly Subscription Quotas</span>
                </label>

                <label className="flex items-center gap-2 rounded border border-amber-900/60 bg-slate-950/60 p-3">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={cfg.maintenance_mode}
                    onChange={(e) =>
                      setCfg({ ...cfg, maintenance_mode: e.target.checked })
                    }
                  />
                  <span>Enable Maintenance Mode (503 for non-admin API traffic)</span>
                </label>

                <label className="flex items-center gap-2 rounded border border-slate-800 bg-slate-950/60 p-3">
                  <input
                    type="checkbox"
                    disabled={!isSuperAdmin}
                    checked={cfg.email_notifications_enabled}
                    onChange={(e) =>
                      setCfg({ ...cfg, email_notifications_enabled: e.target.checked })
                    }
                  />
                  <span>Enable Email Notifications (when SMTP configured)</span>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="default_ai_provider">Default AI Provider</Label>
                  <Input
                    id="default_ai_provider"
                    disabled={!isSuperAdmin}
                    value={cfg.default_ai_provider}
                    onChange={(e) =>
                      setCfg({ ...cfg, default_ai_provider: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="default_ai_model">Default AI Model</Label>
                  <Input
                    id="default_ai_model"
                    disabled={!isSuperAdmin}
                    value={cfg.default_ai_model}
                    onChange={(e) => setCfg({ ...cfg, default_ai_model: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="maintenance_message">Maintenance Banner Message</Label>
                <Input
                  id="maintenance_message"
                  disabled={!isSuperAdmin}
                  value={cfg.maintenance_message}
                  onChange={(e) => setCfg({ ...cfg, maintenance_message: e.target.value })}
                />
              </div>

              {isSuperAdmin ? (
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Save Configuration"}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>
      ) : null}
    </AdminShell>
  );
}
