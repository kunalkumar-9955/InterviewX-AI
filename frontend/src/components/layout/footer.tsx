import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";

export function Footer() {
  return (
    <footer className="border-t border-slate-800/80 bg-slate-950/90">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="space-y-2">
          <BrandLogo />
          <p className="max-w-md text-xs text-slate-400">
            AI-powered interview preparation and company-based recruitment simulation platform.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-sm text-slate-400">
          <Link href="/login" className="hover:text-slate-100 transition-colors">
            Sign in
          </Link>
          <Link href="/register" className="hover:text-slate-100 transition-colors">
            Create account
          </Link>
          <span className="text-xs text-slate-500">
            &copy; {new Date().getFullYear()} InterviewX AI. Phase 1 Foundation.
          </span>
        </div>
      </div>
    </footer>
  );
}
