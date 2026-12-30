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
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/roles", label: "Roles & RBAC", icon: KeyRound },
  { href: "/admin/interviews", label: "Interviews", icon: MessageSquare },
  { href: "/admin/resumes", label: "Resumes", icon: FileText },
  { href: "/admin/evaluations", label: "Evaluations", icon: FileSearch },
  { href: "/admin/placements", label: "Placements", icon: Briefcase },
  { href: "/admin/proctoring", label: "Proctoring", icon: ShieldAlert },
  { href: "/admin/subscriptions", label: "Plans & Billing", icon: CreditCard },
  { href: "/admin/usage", label: "AI Usage & Cost", icon: Cpu },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/system-health", label: "System Health", icon: Activity },
  { href: "/admin/audit-logs", label: "Audit & Backups", icon: ScrollText },
  { href: "/admin/settings", label: "Settings", icon: Settings },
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
          <Card className="border-red-900/60 bg-slate-900/80">
            <CardHeader>
              <CardTitle className="text-red-400">Administrator Access Required</CardTitle>
              <CardDescription>
                Your account role ({role}) does not grant access to the platform admin console.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/dashboard" className="text-sm text-sky-400 hover:underline">
                Return to Candidate Dashboard
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
            <aside className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3 h-fit">
              <div className="mb-3 flex items-center justify-between px-2 pt-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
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
                          ? "bg-sky-600/20 text-sky-300 border border-sky-500/30"
                          : "text-slate-300 hover:bg-slate-800/70 hover:text-slate-100"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </aside>

            <section className="space-y-6 min-w-0">
              <div className="border-b border-slate-800 pb-4">
                <h1 className="text-2xl font-semibold tracking-tight text-slate-50">{title}</h1>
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
