"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Briefcase,
  Cpu,
  CreditCard,
  FileSearch,
  FileText,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  ScrollText,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

const adminNav = [
  { href: "/admin", label: "Admin Dashboard", icon: LayoutDashboard },
  { href: "/admin/users", label: "User Management", icon: Users },
  { href: "/admin/roles", label: "Roles & Access", icon: KeyRound },
  { href: "/admin/interviews", label: "Interviews", icon: MessageSquare },
  { href: "/admin/resumes", label: "Resumes", icon: FileText },
  { href: "/admin/evaluations", label: "Evaluations", icon: FileSearch },
  { href: "/admin/placements", label: "Placements", icon: Briefcase },
  { href: "/admin/proctoring", label: "Proctoring", icon: ShieldAlert },
  { href: "/admin/subscriptions", label: "Subscriptions & Usage", icon: CreditCard },
  { href: "/admin/usage", label: "AI Usage & Cost", icon: Cpu },
  { href: "/admin/analytics", label: "Analytics & Monitoring", icon: BarChart3 },
  { href: "/admin/system-health", label: "System Health", icon: Activity },
  { href: "/admin/audit-logs", label: "Backup & Recovery", icon: ScrollText },
  { href: "/admin/settings", label: "Security & Settings", icon: Settings },
];

export function AdminShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const pathname = usePathname();
  const role = user?.role || (user?.is_staff ? "admin" : "candidate");
  const isAllowed = Boolean(
    user?.is_staff || ["moderator", "admin", "super_admin", "institution_admin"].includes(role)
  );

  return (
    <ProtectedRoute>
      <AppShell>
        {!isAllowed ? (
          <Card className="border-red-500/40 bg-card">
            <CardHeader>
              <CardTitle className="text-red-600 dark:text-red-400">Administrator Access Required</CardTitle>
              <CardDescription>
                Your account role ({role}) does not grant access to the platform admin console.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/dashboard" className="text-sm text-sky-600 hover:underline dark:text-sky-400">
                Return to Candidate Dashboard
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
            <aside className="h-fit rounded-xl border border-border bg-card p-3">
              <div className="mb-3 flex items-center justify-between px-2 pt-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Admin Console
                </span>
                <Badge variant="secondary" className="text-[10px] uppercase">
                  {role.replace("_", " ")}
                </Badge>
              </div>
              <nav className="flex flex-wrap gap-1 lg:flex-col">
                {adminNav.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/admin"
                      ? pathname === "/admin"
                      : pathname?.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium transition-colors",
                        active
                          ? "border border-sky-500/30 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </aside>

            <section className="min-w-0 space-y-6">
              <div className="border-b border-border pb-4">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
                {description ? (
                  <p className="mt-1 text-sm text-slate-400">{description}</p>
                ) : null}
              </div>
              {children}
            </section>
          </div>
        )}
      </AppShell>
    </ProtectedRoute>
  );
}
