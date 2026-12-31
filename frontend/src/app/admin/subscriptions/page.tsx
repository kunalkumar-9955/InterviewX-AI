"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type {
  AdminUserItem,
  BillingEventItem,
  PaymentTransactionItem,
  SubscriptionPlan,
  SubscriptionSummary,
} from "@/types/saas";

export default function AdminSubscriptionsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subs, setSubs] = useState<SubscriptionSummary[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [txs, setTxs] = useState<PaymentTransactionItem[]>([]);
  const [events, setEvents] = useState<BillingEventItem[]>([]);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignPlanCode, setAssignPlanCode] = useState("pro");
  const [editLimits, setEditLimits] = useState<Record<string, { interviews: number; resumes: number }>>({});
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [planRes, subRes, userRes] = await Promise.all([
        saasService.listAdminPlans(),
        saasService.listAdminSubscriptions(1),
        saasService.listAdminUsers({ page: 1 }),
      ]);
      setPlans(planRes.plans);
      const map: Record<string, { interviews: number; resumes: number }> = {};
      planRes.plans.forEach((p) => {
        map[p.id] = {
          interviews: p.interviews_limit_monthly,
          resumes: p.resumes_limit_monthly,
        };
      });
      setEditLimits(map);
      setSubs(subRes.subscriptions);
      setTxs(subRes.transactions);
      setEvents(subRes.billing_events);
      setUsers(userRes.users);
      if (userRes.users.length > 0 && !assignUserId) {
        setAssignUserId(userRes.users[0].id);
      }
    } catch (err) {
      toast.error(extractApiError(err, "Failed to load subscription data.").message);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSavePlan(plan: SubscriptionPlan) {
    const vals = editLimits[plan.id];
    if (!vals) return;
    setBusy(true);
    try {
      await saasService.updateAdminPlan(plan.id, {
        interviews_limit_monthly: Number(vals.interviews),
        resumes_limit_monthly: Number(vals.resumes),
      });
      toast.success(`Updated ${plan.name} quotas.`);
      await load();
    } catch (err) {
      toast.error(extractApiError(err, "Failed to update plan.").message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignUserId) return;
    setBusy(true);
    try {
      await saasService.assignUserPlan({ user_id: assignUserId, plan_code: assignPlanCode });
      toast.success("Plan assigned cleanly.");
      await load();
    } catch (err) {
      toast.error(extractApiError(err, "Failed to assign plan.").message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell
      title="Subscription & Usage Management"
      description="Configure monthly resource allowances, inspect user subscriptions, and audit payment/webhook logs."
    >
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.id} className="bg-slate-900/60">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{p.name}</CardTitle>
                <Badge variant={p.is_active ? "success" : "secondary"}>{p.code}</Badge>
              </div>
              <CardDescription>${(p.monthly_price_cents / 100).toFixed(2)} / mo</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <Label htmlFor={`int-${p.id}`}>Monthly Interviews Limit</Label>
                <Input
                  id={`int-${p.id}`}
                  type="number"
                  min={0}
                  disabled={!isSuperAdmin}
                  value={editLimits[p.id]?.interviews ?? p.interviews_limit_monthly}
                  onChange={(e) =>
                    setEditLimits((prev) => ({
                      ...prev,
                      [p.id]: {
                        ...prev[p.id],
                        interviews: Number(e.target.value),
                      },
                    }))
                  }
                />
              </div>
              <div>
                <Label htmlFor={`res-${p.id}`}>Monthly Resumes Limit</Label>
                <Input
                  id={`res-${p.id}`}
                  type="number"
                  min={0}
                  disabled={!isSuperAdmin}
                  value={editLimits[p.id]?.resumes ?? p.resumes_limit_monthly}
                  onChange={(e) =>
                    setEditLimits((prev) => ({
                      ...prev,
                      [p.id]: {
                        ...prev[p.id],
                        resumes: Number(e.target.value),
                      },
                    }))
                  }
                />
              </div>
              {isSuperAdmin ? (
                <Button size="sm" disabled={busy} onClick={() => handleSavePlan(p)}>
                  Save Limits
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      {isSuperAdmin ? (
        <Card className="bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base">Manual Subscription Override</CardTitle>
            <CardDescription>
              Super Admin tier assignment (logged in immutable audit trail).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAssign} className="flex flex-wrap items-end gap-3 text-xs">
              <div className="space-y-1">
                <Label>Account</Label>
                <select
                  value={assignUserId}
                  onChange={(e) => setAssignUserId(e.target.value)}
                  className="h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-slate-200"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.email} ({u.plan_code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Plan</Label>
                <select
                  value={assignPlanCode}
                  onChange={(e) => setAssignPlanCode(e.target.value)}
                  className="h-9 rounded-md border border-slate-700 bg-slate-950 px-2 text-slate-200"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm" disabled={busy}>
                Assign Plan
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base">Active Subscriptions ({subs.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {subs.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-3 py-2"
              >
                <div>
                  <p className="font-medium text-slate-100">{s.user_email}</p>
                  <p className="text-slate-400">
                    {s.plan?.name} · {s.billing_interval}
                  </p>
                </div>
                <Badge variant="secondary">{s.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="bg-slate-900/60">
          <CardHeader>
            <CardTitle className="text-base">Billing Transactions &amp; Webhooks</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {txs.length === 0 && events.length === 0 ? (
              <p className="text-slate-400">No payment transactions or webhook events recorded.</p>
            ) : (
              txs.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-3 py-2"
                >
                  <span>
                    {t.user_email} · {t.plan_code} ({t.provider_name})
                  </span>
                  <Badge variant="secondary">{t.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
