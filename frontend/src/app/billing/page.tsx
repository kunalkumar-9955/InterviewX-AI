"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, CreditCard, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type {
  PaymentTransactionItem,
  SubscriptionPlan,
  UsageTransactionItem,
  UserEntitlement,
} from "@/types/saas";

function formatPrice(cents: number, currency: string): string {
  if (cents === 0) return "$0 / free";
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

export default function BillingPage() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [usageTxs, setUsageTxs] = useState<UsageTransactionItem[]>([]);
  const [payTxs, setPayTxs] = useState<PaymentTransactionItem[]>([]);
  const [gateway, setGateway] = useState<{ provider_name: string; configured: boolean } | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [planRes, subRes] = await Promise.all([
        saasService.listPlans(),
        saasService.getMySubscription(),
      ]);
      setPlans(planRes.plans);
      setEntitlement(subRes.entitlement);
      setUsageTxs(subRes.usage_transactions);
      setPayTxs(subRes.payment_transactions);
      setGateway(subRes.payment_gateway);
    } catch (err) {
      toast.error(extractApiError(err, "Failed to load subscription details.").message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handlePlanChange(planCode: string) {
    setBusyCode(planCode);
    try {
      const res = await saasService.changePlan({ plan_code: planCode, billing_interval: "monthly" });
      toast.success(
        res.subscription
          ? `Plan switched to ${planCode.toUpperCase()}.`
          : "Checkout initialized; awaiting verified webhook confirmation."
      );
      await loadAll();
    } catch (err) {
      toast.error(extractApiError(err, "Could not change subscription plan.").message);
    } finally {
      setBusyCode(null);
    }
  }

  async function handleCancel() {
    setBusyCode("cancel");
    try {
      await saasService.cancelSubscription(false);
      toast.success("Auto-renewal cancelled at period end.");
      await loadAll();
    } catch (err) {
      toast.error(extractApiError(err, "Failed to cancel subscription.").message);
    } finally {
      setBusyCode(null);
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="space-y-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-slate-50">
                Subscription, Quotas &amp; Billing
              </h1>
              <p className="text-sm text-slate-400">
                Real monthly resource allowances enforced atomically across resumes, interviews,
                evaluations, and placement drives.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </div>

          {gateway && !gateway.configured ? (
            <div className="flex items-start gap-3 rounded-lg border border-amber-800/70 bg-amber-950/30 p-4 text-sm text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-medium">
                  Payment Gateway Status: {gateway.provider_name.toUpperCase()} (Unconfigured)
                </p>
                <p className="mt-0.5 text-xs text-amber-300/90">
                  Live Stripe/Razorpay credentials are not configured in this environment. Free
                  tier switches succeed directly; paid upgrades are blocked safely without fake
                  charges unless an administrator assigns a tier or enables webhook sandbox mode.
                </p>
              </div>
            </div>
          ) : null}

          {entitlement ? (
            <Card className="bg-slate-900/60">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-sky-400" />
                    Current Plan: {entitlement.plan.name}
                  </CardTitle>
                  <CardDescription>
                    Billing Period: {entitlement.period_key} · Status:{" "}
                    {entitlement.subscription.status}
                  </CardDescription>
                </div>
                {entitlement.plan.monthly_price_cents > 0 &&
                !entitlement.subscription.cancel_at_period_end ? (
                  <Button variant="outline" size="sm" onClick={handleCancel} disabled={busyCode === "cancel"}>
                    Cancel Auto-Renewal
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {(
                  [
                    ["Interviews", entitlement.quotas?.interviews],
                    ["Resumes", entitlement.quotas?.resumes],
                    ["Evaluations", entitlement.quotas?.evaluations],
                    ["Placements", entitlement.quotas?.placements],
                  ] as const
                ).map(([label, slot]) => {
                  const used = slot?.used ?? 0;
                  const limit = slot?.limit ?? 0;
                  const reserved = slot?.reserved ?? 0;
                  const remaining = slot?.remaining ?? Math.max(0, limit - used - reserved);
                  return (
                    <div
                      key={label}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5"
                    >
                      <p className="text-xs text-slate-400">{label}</p>
                      <p className="mt-1 text-xl font-semibold text-slate-100">
                        {used} / {limit}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {remaining} remaining ({reserved} reserved)
                      </p>
                    </div>
                  );
                })}
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                  <p className="text-xs text-slate-400">AI Telemetry Calls</p>
                  <p className="mt-1 text-xl font-semibold text-slate-100">
                    {entitlement.quotas?.ai_requests?.used ?? 0} /{" "}
                    {entitlement.quotas?.ai_requests?.limit ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Real logged calls</p>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-100">Available Tiers</h2>
            <div className="grid gap-4 md:grid-cols-3">
              {plans.map((plan) => {
                const isCurrent = entitlement?.plan?.code === plan.code;
                return (
                  <Card
                    key={plan.id}
                    className={
                      isCurrent
                        ? "border-sky-500/60 bg-slate-900/80"
                        : "border-slate-800 bg-slate-900/60"
                    }
                  >
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle>{plan.name}</CardTitle>
                        {isCurrent ? <Badge variant="success">Current</Badge> : null}
                      </div>
                      <CardDescription>{plan.description}</CardDescription>
                      <p className="pt-2 text-2xl font-bold text-slate-50">
                        {formatPrice(plan.monthly_price_cents, plan.currency)}
                        {plan.monthly_price_cents > 0 ? (
                          <span className="text-xs font-normal text-slate-400"> / month</span>
                        ) : null}
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs text-slate-300">
                      <ul className="space-y-1.5">
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" />
                          {plan.interviews_limit_monthly} AI interviews / month
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" />
                          {plan.resumes_limit_monthly} resume analyses / month
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" />
                          {plan.evaluations_limit_monthly} evaluation reports / month
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" />
                          {plan.placements_limit_monthly} placement drives / month
                        </li>
                      </ul>
                      <Button
                        className="w-full"
                        variant={isCurrent ? "outline" : "default"}
                        disabled={isCurrent || busyCode !== null}
                        onClick={() => handlePlanChange(plan.code)}
                      >
                        {isCurrent
                          ? "Active Tier"
                          : busyCode === plan.code
                            ? "Processing..."
                            : plan.monthly_price_cents === 0
                              ? "Switch to Free"
                              : `Upgrade to ${plan.name}`}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">Usage Ledger</CardTitle>
                <CardDescription>Atomic quota reservations, commits, and releases.</CardDescription>
              </CardHeader>
              <CardContent>
                {usageTxs.length === 0 ? (
                  <p className="text-xs text-slate-400">No usage transactions recorded yet.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {usageTxs.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-medium capitalize text-slate-200">
                            {tx.feature_type} · {tx.action}
                          </p>
                          <p className="text-slate-400">
                            {new Date(tx.created_at).toLocaleString()}
                          </p>
                        </div>
                        <Badge variant={tx.status === "committed" ? "success" : "secondary"}>
                          {tx.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">Payment Transactions</CardTitle>
                <CardDescription>Verified billing intents and gateway status.</CardDescription>
              </CardHeader>
              <CardContent>
                {payTxs.length === 0 ? (
                  <p className="text-xs text-slate-400">No payment transactions yet.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {payTxs.map((pt) => (
                      <div
                        key={pt.id}
                        className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-medium text-slate-200">
                            {pt.plan_code.toUpperCase()} · {pt.provider_name}
                          </p>
                          <p className="text-slate-400">{pt.external_transaction_id}</p>
                        </div>
                        <Badge variant={pt.status === "succeeded" ? "success" : "secondary"}>
                          {pt.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
