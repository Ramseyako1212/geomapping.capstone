"use client";

import { useEffect } from "react";

/**
 * In dev, some browser extensions (e.g. MetaMask) inject scripts that call
 * `ethereum.request` and reject when the extension is not installed. That
 * surfaces as an unhandled promise rejection and triggers the Next.js error
 * overlay even though our app does not use Web3. Swallow those rejections
 * in development only.
 */
export function DevExtensionErrorFilter() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;

    const isWalletExtensionNoise = (reason: unknown) => {
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : "";
      const lower = msg.toLowerCase();
      return (
        lower.includes("metamask") ||
        lower.includes("failed to connect to metamask") ||
        (lower.includes("wallet") && lower.includes("extension not found"))
      );
    };

    const onUnhandledRejection = (e: PromiseRejectionEvent) => {
      if (isWalletExtensionNoise(e.reason)) {
        e.preventDefault();
      }
    };

    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () =>
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
  }, []);

  return null;
}
