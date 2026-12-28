import type { Metadata } from "next";

import { AppProviders } from "@/providers/app-providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "InterviewX AI — AI-Powered Interview & Placement Simulation",
    template: "%s | InterviewX AI",
  },
  description:
    "Prepare for technical, HR, and company-specific recruitment rounds with InterviewX AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 font-sans text-slate-100 antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
