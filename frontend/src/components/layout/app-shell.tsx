"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Briefcase,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { BrandLogo } from "@/components/layout/brand-logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { saasService } from "@/services/saas.service";
import type { NotificationItem } from "@/types/saas";

function getInitials(name?: string): string {
  if (!name) return "IX";
  const parts = name.trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/resumes", label: "Resumes", icon: FileText },
  { href: "/interviews", label: "Interviews", icon: MessageSquare },
  { href: "/placements", label: "Placements", icon: Briefcase },
  { href: "/billing", label: "Billing", icon: CreditCard },
  { href: "/profile", label: "Profile", icon: UserIcon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const hasAdminAccess = Boolean(
    user?.is_staff ||
      ["moderator", "admin", "super_admin", "institution_admin"].includes(user?.role || "")
  );

  const effectiveNavItems = hasAdminAccess
    ? [
        ...navItems,
        { href: "/admin/proctoring", label: "Integrity Reviews", icon: ShieldAlert },
        { href: "/admin", label: "Admin Console", icon: ShieldCheck },
      ]
    : navItems;

  useEffect(() => {
    let active = true;
    if (!isAuthenticated || !user) return;
    if (typeof saasService?.listNotifications !== "function") return;
    saasService
      .listNotifications()
      .then((res) => {
        if (!active) return;
        setNotifications(res.notifications || []);
        setUnreadCount(res.unread_count || 0);
      })
      .catch(() => {
        // Silent fallback so unmocked test shells never throw
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, user]);

  async function handleMarkAllRead() {
    try {
      await saasService.markNotificationsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // ignore
    }
  }

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
      toast.success("You have been signed out.");
      router.replace("/login");
    } catch {
      toast.error("Unable to complete sign out. Redirecting to login.");
      router.replace("/login");
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <BrandLogo href="/dashboard" />
            <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
              {effectiveNavItems.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname?.startsWith(`${item.href}/`));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap",
                      active
                        ? "bg-slate-800/90 text-slate-100"
                        : "text-slate-400 hover:bg-slate-900 hover:text-slate-100"
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex items-center gap-3 relative">
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative rounded-md p-2 text-slate-300 hover:bg-slate-900 hover:text-slate-100"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-sky-500 px-1 text-[10px] font-bold text-slate-950">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                ) : null}
              </button>
              {notifOpen ? (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-slate-800 bg-slate-900 p-3 shadow-xl z-40">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                      Notifications
                    </span>
                    {unreadCount > 0 ? (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs text-sky-400 hover:underline"
                      >
                        Mark all read
                      </button>
                    ) : null}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      No notifications yet.
                    </p>
                  ) : (
                    <ul className="max-h-64 space-y-2 overflow-y-auto">
                      {notifications.slice(0, 8).map((n) => (
                        <li
                          key={n.id}
                          className={cn(
                            "rounded-md border p-2 text-xs",
                            n.is_read
                              ? "border-slate-800/80 bg-slate-950/40 text-slate-400"
                              : "border-sky-500/40 bg-sky-950/20 text-slate-200"
                          )}
                        >
                          <p className="font-medium text-slate-100">{n.title}</p>
                          <p className="mt-0.5 text-slate-400">{n.message}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            <Link
              href="/profile"
              className="flex items-center gap-2.5 rounded-md px-2 py-1 hover:bg-slate-900 transition-colors"
            >
              <Avatar className="h-8 w-8">
                {user?.profile?.profile_image ? (
                  <AvatarImage src={user.profile.profile_image} alt={user.full_name} />
                ) : null}
                <AvatarFallback>{getInitials(user?.full_name)}</AvatarFallback>
              </Avatar>
              <div className="text-left leading-tight">
                <p className="text-sm font-medium text-slate-100">{user?.full_name}</p>
                <p className="text-xs text-slate-400">{user?.email}</p>
              </div>
            </Link>

            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="border-slate-700 text-slate-200 hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {isLoggingOut ? "Signing out..." : "Logout"}
            </Button>
          </div>

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-md p-2 text-slate-300 hover:bg-slate-900 md:hidden"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-slate-800 bg-slate-950 px-4 py-4 md:hidden">
            <div className="mb-4 flex items-center gap-3">
              <Avatar className="h-9 w-9">
                {user?.profile?.profile_image ? (
                  <AvatarImage src={user.profile.profile_image} alt={user.full_name} />
                ) : null}
                <AvatarFallback>{getInitials(user?.full_name)}</AvatarFallback>
              </Avatar>
              <div>
                <p className="text-sm font-medium text-slate-100">{user?.full_name}</p>
                <p className="text-xs text-slate-400">{user?.email}</p>
              </div>
            </div>
            <nav className="flex flex-col gap-1">
              {effectiveNavItems.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname?.startsWith(`${item.href}/`));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium",
                      active
                        ? "bg-slate-800 text-slate-100"
                        : "text-slate-300 hover:bg-slate-900"
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
              <Button
                variant="outline"
                size="sm"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="mt-2 justify-start border-slate-700 text-slate-200"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {isLoggingOut ? "Signing out..." : "Logout"}
              </Button>
            </nav>
          </div>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
