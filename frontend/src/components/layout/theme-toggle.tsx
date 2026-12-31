"use client";

import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/providers/theme-provider";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`h-9 w-9 rounded-md border border-border/80 bg-background/60 text-foreground hover:bg-accent ${className}`}
    >
      <Sun className="hidden h-4 w-4 text-amber-500 dark:block" aria-hidden="true" />
      <Moon className="block h-4 w-4 text-slate-700 dark:hidden" aria-hidden="true" />
    </Button>
  );
}
