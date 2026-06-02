"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

import InfrastructureManager, { type ServiceMode } from "./InfrastructureManager";

function MapNodesPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tabParam = searchParams.get("tab");

  const resolveMode = useCallback((): ServiceMode => {
    return tabParam === "vendo" ? "vendo" : "restroom";
  }, [tabParam]);

  const [mode, setMode] = useState<ServiceMode>(resolveMode);

  useEffect(() => {
    setMode(resolveMode());
  }, [resolveMode]);

  const handleModeChange = (next: ServiceMode) => {
    setMode(next);
    router.replace(`/dashboard/infrastructure?tab=${next}`, { scroll: false });
  };

  return (
    <InfrastructureManager
      mode={mode}
      showTabs
      onModeChange={handleModeChange}
    />
  );
}

export default function InfrastructurePage() {
  return (
    <Suspense
      fallback={
        <div className="dashboard-page dashboard-empty">
          <Loader2 className="w-10 h-10 animate-spin text-teal-500" />
        </div>
      }
    >
      <MapNodesPageContent />
    </Suspense>
  );
}
