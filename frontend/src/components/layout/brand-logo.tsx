import Link from "next/link";
import { Sparkles } from "lucide-react";

export function BrandLogo({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 rounded-md text-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/15 text-sky-600 dark:text-sky-400">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="text-base font-semibold tracking-tight">
        InterviewX <span className="text-sky-600 dark:text-sky-400">AI</span>
      </span>
    </Link>
  );
}
