"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import {
  AdminDistributionBarChart,
  AdminTimeSeriesChart,
} from "@/components/analytics/saas-charts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";

interface AdminAnalyticsData {
  subscription_conversion?: {
    conversion_rate_percent?: number;
    paid_active_subscriptions?: number;
    total_users?: number;
  };
  resume_volume?: number;
  evaluations_by_rubric?: Array<{ rubric_version: string; count: number; avg_score: number }>;
  registrations_by_day?: Array<Record<string, unknown>>;
  ai_by_day?: Array<Record<string, unknown>>;
  interviews_by_type?: Array<Record<string, unknown>>;
  placement_round_qualification?: Array<Record<string, unknown>>;
}

export default function AdminAnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AdminAnalyticsData | null>(null);

  useEffect(() => {
    saasService
      .getAdminAnalytics(days)
      .then(setData)
      .catch((err) => toast.error(extractApiError(err, "Failed to load analytics.").message));
  }, [days]);

  return (
    <AdminShell
      title="Platform Analytics"
      description="PostgreSQL-aggregated trends across user growth, interview volume, placement qualification rates, and AI reliability."
    >
      <div className="flex items-center justify-end gap-2">
        {[7, 30, 90].map((d) => (
          <Button
            key={d}
            size="sm"
            variant={days === d ? "default" : "outline"}
            onClick={() => setDays(d)}
          >
            Last {d} Days
          </Button>
        ))}
      </div>

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="bg-slate-900/60">
              <CardHeader className="pb-1">
                <CardDescription>Paid Subscription Conversion</CardDescription>
                <CardTitle className="text-2xl">
                  {data.subscription_conversion?.conversion_rate_percent ?? 0}%
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-400">
                {data.subscription_conversion?.paid_active_subscriptions ?? 0} paid /{" "}
                {data.subscription_conversion?.total_users ?? 0} total accounts
              </CardContent>
            </Card>
            <Card className="bg-slate-900/60">
              <CardHeader className="pb-1">
                <CardDescription>Resumes Uploaded ({days}d)</CardDescription>
                <CardTitle className="text-2xl">{data.resume_volume ?? 0}</CardTitle>
              </CardHeader>
            </Card>
            <Card className="bg-slate-900/60">
              <CardHeader className="pb-1">
                <CardDescription>Compatible Evaluation Rubrics</CardDescription>
                <CardTitle className="text-2xl">
                  {(data.evaluations_by_rubric || []).length}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-slate-400">
                Scores never mixed across incompatible rubrics.
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">User Registrations Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                <AdminTimeSeriesChart
                  data={data.registrations_by_day || []}
                  dataKey="count"
                  primaryName="Registrations"
                />
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">AI Requests &amp; Failures Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                <AdminTimeSeriesChart
                  data={data.ai_by_day || []}
                  dataKey="requests"
                  secondaryKey="errors"
                  primaryName="Total AI Calls"
                  secondaryName="Failures/Timeouts"
                />
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">Interviews by Type</CardTitle>
              </CardHeader>
              <CardContent>
                <AdminDistributionBarChart
                  data={data.interviews_by_type || []}
                  categoryKey="interview_type"
                  valueKey="total"
                  secondaryKey="completed"
                  valueName="Created"
                  secondaryName="Completed"
                />
              </CardContent>
            </Card>

            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle className="text-base">Placement Round Qualification</CardTitle>
              </CardHeader>
              <CardContent>
                <AdminDistributionBarChart
                  data={data.placement_round_qualification || []}
                  categoryKey="round_type"
                  valueKey="total"
                  secondaryKey="qualified"
                  valueName="Attempts"
                  secondaryName="Qualified"
                />
              </CardContent>
            </Card>
          </div>
        </>
      ) : (
        <p className="text-sm text-slate-400">Aggregating analytics...</p>
      )}
    </AdminShell>
  );
}
