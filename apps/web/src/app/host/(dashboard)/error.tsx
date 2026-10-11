"use client";

import { DashboardErrorView } from "@/features/host/DashboardErrorView";

/** Errors inside dashboard pages: the shell (top bar) stays visible. */
export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <DashboardErrorView reset={reset} />;
}
