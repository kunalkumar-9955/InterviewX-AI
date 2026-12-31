import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";

export function Footer() {
  return (
    <footer className="border-t border-border bg-background/95">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="space-y-1.5">
          <BrandLogo />
          <p className="max-w-md text-xs text-muted-foreground">
            AI-powered interview preparation, resume intelligence, and company placement simulation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <Link href="/dashboard" className="transition-colors hover:text-foreground">
            Dashboard
          </Link>
          <Link href="/interviews" className="transition-colors hover:text-foreground">
            Interviews
          </Link>
          <Link href="/resumes" className="transition-colors hover:text-foreground">
            Resumes
          </Link>
          <Link href="/placements" className="transition-colors hover:text-foreground">
            Placements
          </Link>
          <Link href="/login" className="transition-colors hover:text-foreground">
            Sign in
          </Link>
          <span className="text-xs text-muted-foreground">&copy; 2026 Kunal Kumar</span>
        </div>
      </div>
    </footer>
  );
}
