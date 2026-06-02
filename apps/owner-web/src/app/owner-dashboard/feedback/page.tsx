"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import DescriptiveAnalytics from "@/components/DescriptiveAnalytics";

export default function OwnerFeedbackAnalyticsPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-4 pb-6">
      <Link
        href="/owner-dashboard"
        className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-teal-400 transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to dashboard
      </Link>
      <DescriptiveAnalytics showHeader />
    </div>
  );
}
