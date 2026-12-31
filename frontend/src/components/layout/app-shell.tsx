"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Briefcase,
  ChevronDown,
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
import { Footer } from "@/components/layout/footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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

const primaryNavItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/resumes", label: "Resumes", icon: FileText },
  { href: "/interviews", label: "Interviews", icon: MessageSquare },
  { href: "/placements", label: "Placements", icon: Briefcase },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const hasAdminAccess = Boolean(
    user?.is_staff ||
      ["moderator", "admin", "super_admin", "institution_admin"].includes(user?.role || "")
  );

  const desktopNavItems = hasAdminAccess
    ? [...primaryNavItems, { href: "/admin", label: "Admin", icon: ShieldCheck }]
    : primaryNavItems;

  const mobileNavItems = [
    ...primaryNavItems,
    { href: "/billing", label: "Billing & Plan", icon: CreditCard },
    { href: "/profile", label: "Profile", icon: UserIcon },
    ...(hasAdminAccess
      ? [
          { href: "/admin/proctoring", label: "Integrity Reviews", icon: ShieldAlert },
          { href: "/admin", label: "Admin Console", icon: ShieldCheck },
        ]
      : []),
  ];

  useEffect(() => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setProfileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotifOpen(false);
        setProfileMenuOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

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
    setProfileMenuOpen(false);
    setMobileMenuOpen(false);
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
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:gap-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 lg:gap-6">
            <BrandLogo href="/dashboard" />
            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-0.5 lg:gap-1">
              {desktopNavItems.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname?.startsWith(`${item.href}/`));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:px-3 lg:text-sm",
                      active
                        ? "bg-accent text-foreground"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />

            {/* Notifications popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  setProfileMenuOpen(false);
                  setNotifOpen((prev) => !prev);
                }}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-border/80 bg-background/60 text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                ) : null}
              </button>
              {notifOpen ? (
                <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg">
                  <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Notifications
                    </span>
                    {unreadCount > 0 ? (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Mark all read
                      </button>
                    ) : null}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      No notifications yet.
                    </p>
                  ) : (
                    <ul className="max-h-64 space-y-2 overflow-y-auto">
                      {notifications.slice(0, 8).map((n) => (
                        <li
                          key={n.id}
                          className={cn(
                            "rounded-md border p-2.5 text-xs",
                            n.is_read
                              ? "border-border bg-muted/40 text-muted-foreground"
                              : "border-sky-500/40 bg-sky-500/10 text-foreground"
                          )}
                        >
                          <p className="font-medium text-foreground">{n.title}</p>
                          <p className="mt-0.5 text-muted-foreground">{n.message}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            {/* Compact Desktop Profile / More Menu */}
            <div className="relative hidden md:block" ref={profileMenuRef}>
              <button
                type="button"
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                onClick={() => {
                  setNotifOpen(false);
                  setProfileMenuOpen((prev) => !prev);
                }}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-border/80 bg-background/60 px-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Avatar className="h-6 w-6">
                  {user?.profile?.profile_image ? (
                    <AvatarImage src={user.profile.profile_image} alt={user.full_name} />
                  ) : null}
                  <AvatarFallback className="text-[11px]">
                    {getInitials(user?.full_name)}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden max-w-[130px] truncate lg:inline">
                  {user?.full_name || "Account"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              </button>

              {profileMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 z-40 mt-2 w-60 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
                >
                  <div className="border-b border-border px-2.5 py-2">
                    <p className="truncate text-sm font-medium text-foreground">
                      {user?.full_name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                  </div>

                  <div className="py-1">
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-accent"
                    >
                      <UserIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      Profile
                    </Link>
                    <Link
                      href="/billing"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-accent"
                    >
                      <CreditCard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      Billing &amp; Usage
                    </Link>
                    {hasAdminAccess ? (
                      <>
                        <Link
                          href="/admin/proctoring"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-accent"
                        >
                          <ShieldAlert
                            className="h-4 w-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                          Integrity Reviews
                        </Link>
                        <Link
                          href="/admin"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-accent"
                        >
                          <ShieldCheck
                            className="h-4 w-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                          Admin Console
                        </Link>
                      </>
                    ) : null}
                  </div>

                  <div className="border-t border-border pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={isLoggingOut}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      {isLoggingOut ? "Signing out..." : "Logout"}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border/80 text-foreground transition-colors hover:bg-accent md:hidden"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-border bg-background px-4 py-4 md:hidden">
            <div className="mb-4 flex items-center gap-3 border-b border-border pb-3">
              <Avatar className="h-9 w-9">
                {user?.profile?.profile_image ? (
                  <AvatarImage src={user.profile.profile_image} alt={user.full_name} />
                ) : null}
                <AvatarFallback>{getInitials(user?.full_name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{user?.full_name}</p>
                <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
              </div>
            </div>
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {mobileNavItems.map((item) => {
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
                      "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-accent text-foreground"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="mt-2 flex items-center gap-2.5 rounded-md border border-border px-3 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {isLoggingOut ? "Signing out..." : "Logout"}
              </button>
            </nav>
          </div>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>

      <Footer />
    </div>
  );
}
